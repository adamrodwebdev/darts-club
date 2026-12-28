<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\ClubEvent\EventReminders;
use App\Entity\Notification;
use App\Entity\PushSubscription;
use App\Entity\User;
use App\Enum\Role;
use App\Notification\Category;
use App\Notification\MemberNotifier;
use App\Notification\NotificationContent;
use App\Notification\Push\PushEndpoint;
use App\Notification\RealtimeTopics;
use App\Notification\Recipients;
use App\Repository\NotificationRepository;
use App\Repository\UserRepository;
use App\Security\OAuthProfile;
use App\Security\OAuthUserResolver;
use App\Tests\ApiTestCase;
use App\Tests\Double\FakePushSender;
use App\Tests\Double\MercureRecorder;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mime\Email;

/**
 * À qui le club écrit : aux comptes acceptés par le bureau, sur les quatre canaux (email, téléphone,
 * direct, centre de notifications). Les emails du compte lui-même partent dans tous les cas.
 */
final class ClubMessageRecipientsTest extends ApiTestCase
{
    use BoardScenario;

    private const PRESIDENT = 'president@example.com';
    private const SECRETARY = 'secretary@example.com';
    private const ACCEPTED = 'accepted@example.com';
    private const WAITING = 'waiting@example.com';

    private const PRESIDENT_MESSAGE = ['label' => 'reunion', 'title' => 'Réunion', 'body' => 'Jeudi 20 h au local.'];
    private const MEMBERS_EVENING = [
        'title' => 'Soirée des adhérents', 'description' => 'Entre nous.', 'location' => 'Salle des fêtes, Bellevesvre',
        'startsAt' => '2026-10-24T14:00:00+02:00', 'endsAt' => '2026-10-24T20:00:00+02:00',
    ];

    /** @return iterable<string, array{string, array<string, string>}> */
    public static function messagesToTheWholeClub(): iterable
    {
        yield 'une annonce' => ['/api/admin/announcements', ['title' => 'Nouveau local', 'body' => 'Rendez-vous rue des Fléchettes.']];
        yield 'un message du président' => ['/api/admin/broadcasts', self::PRESIDENT_MESSAGE];
        yield 'une soirée entre adhérents' => ['/api/events', self::MEMBERS_EVENING];
    }

    /** @param array<string, string> $message */
    #[DataProvider('messagesToTheWholeClub')]
    public function testAMessageToTheWholeClubReachesTheAcceptedAccountsOnEveryChannel(string $uri, array $message): void
    {
        $this->openTheClub();

        $this->postJson($uri, $message);

        self::assertResponseStatusCodeSame(201);
        $this->assertReachedOnEveryChannel(self::ACCEPTED, self::PRESIDENT);
    }

    public function testACancelledEveningIsToldToTheAcceptedAccounts(): void
    {
        $this->openTheClub();
        $this->postJson('/api/events', self::MEMBERS_EVENING);
        $evening = $this->digString($this->json(), 'id');

        $this->postJson("/api/events/{$evening}/cancel", ['reason' => 'Salle indisponible']);

        self::assertResponseStatusCodeSame(204);
        $this->assertReachedOnEveryChannel(self::ACCEPTED, self::PRESIDENT);
    }

    public function testTheReminderAWeekBeforeReachesTheAcceptedAccounts(): void
    {
        $this->createUser(self::ACCEPTED);
        $this->createUser(self::WAITING, approved: false);
        $this->evening('2026-10-22 20:00');
        $this->giveEveryoneAPhone();
        $this->service('clock', MockClock::class)->modify('2026-10-15 19:00:00');

        self::assertSame(1, $this->service(EventReminders::class, EventReminders::class)->sendDue());

        $this->assertReachedOnEveryChannel(self::ACCEPTED, 'organizer1@example.com');
    }

    public function testAMessageToChosenAccountsFollowsTheSameRule(): void
    {
        $accepted = $this->createUser(self::ACCEPTED);
        $waiting = $this->createUser(self::WAITING, approved: false);
        $this->giveEveryoneAPhone();

        $this->notify(Recipients::users($accepted->getId(), $waiting->getId()));

        $this->assertReachedOnEveryChannel(self::ACCEPTED);
    }

    public function testARoleOnTheBoardIsWorthTheAcceptance(): void
    {
        $this->createUser(self::SECRETARY, approved: false)->grantRole(Role::Secretary);
        $this->giveEveryoneAPhone();

        $this->notify(Recipients::allMembers());

        $this->assertReachedOnEveryChannel(self::SECRETARY);
    }

    public function testThePresidentAndTheJournalHaveTheExactNumberOfRecipients(): void
    {
        $this->createUser('unconfirmed@example.com', verified: false);
        $this->createUser('suspended@example.com')->suspend('Départ du club', $this->now());
        $this->createUser(self::SECRETARY, approved: false)->grantRole(Role::Secretary);
        $this->openTheClub();

        $this->postJson('/api/admin/broadcasts', self::PRESIDENT_MESSAGE);

        self::assertResponseStatusCodeSame(201);
        self::assertSame(3, $this->json()['recipientCount'], 'l\'adhérent, la secrétaire et le président');
        self::assertSame(['recipients' => 3], $this->auditTrail()[0]['details']);
        self::assertCount(3, $this->mailedAddresses());
    }

    public function testThePresidentIsAskedForAnActiveMemberWhenNoChosenAccountIsAccepted(): void
    {
        $this->openTheClub();
        $waiting = $this->account(self::WAITING);

        $this->postJson('/api/admin/broadcasts', self::PRESIDENT_MESSAGE + ['userIds' => [$waiting->getId()->toRfc4122()]]);

        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('Sélectionne au moins un adhérent actif.', json_encode($this->json(), \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE));
        self::assertSame([], $this->mailedAddresses());
    }

    public function testTheExportListsTheClubMessagesOnceTheAccountIsAccepted(): void
    {
        $account = $this->createUser(self::WAITING, approved: false);
        $this->entityManager()->persist(new Notification($account, new NotificationContent(Category::Meeting, 'Réunion', 'Jeudi 20 h au local.'), $this->now()));
        $this->entityManager()->flush();

        self::assertSame([], $this->notificationsExportedBy(self::WAITING));

        $this->account(self::WAITING)->approve($this->now());
        $this->entityManager()->flush();
        self::assertCount(1, $this->notificationsExportedBy(self::WAITING));
    }

    /** @return iterable<string, array{string, array<string, string>}> */
    public static function requestsAboutTheAccountItself(): iterable
    {
        yield 'un nouveau mot de passe' => ['/api/auth/password/forgot', ['email' => self::WAITING]];
        yield 'une inscription avec une adresse déjà connue' => ['/api/auth/register', ['email' => self::WAITING, 'password' => self::PASSWORD]];
    }

    /** @param array<string, string> $request */
    #[DataProvider('requestsAboutTheAccountItself')]
    public function testTheEmailsOfTheAccountItselfLeaveBeforeItIsAccepted(string $uri, array $request): void
    {
        $this->createUser(self::WAITING, approved: false);

        $this->postJson($uri, $request);

        self::assertResponseIsSuccessful();
        self::assertSame([self::WAITING], $this->mailedAddresses());
    }

    public function testALinkedAccountIsToldByEmailBeforeTheAccountIsAccepted(): void
    {
        $this->createUser(self::WAITING, approved: false);

        $this->service(OAuthUserResolver::class, OAuthUserResolver::class)
            ->resolve(new OAuthProfile(provider: 'google', subject: 'google-subject-1', email: self::WAITING, emailVerified: true));

        self::assertSame([self::WAITING], $this->mailedAddresses());
    }

    /** Un adhérent, un compte que le bureau n'a pas encore accepté et le président, connecté ; un téléphone chacun. */
    private function openTheClub(): void
    {
        $this->createUser(self::ACCEPTED);
        $this->createUser(self::WAITING, approved: false);
        $this->board([self::PRESIDENT => Role::President]);
        $this->giveEveryoneAPhone();
        $this->loginAs(self::PRESIDENT);
    }

    private function giveEveryoneAPhone(): void
    {
        $em = $this->entityManager();
        foreach ($this->service(UserRepository::class, UserRepository::class)->findAll() as $account) {
            $em->persist(new PushSubscription($account, new PushEndpoint(self::phoneOf($account), 'key', 'auth'), $this->now()));
        }
        $em->flush();
    }

    private static function phoneOf(User $account): string
    {
        return 'https://fcm.googleapis.com/fcm/send/'.$account->getId()->toRfc4122();
    }

    private function account(string $email): User
    {
        $account = $this->service(UserRepository::class, UserRepository::class)->findOneBy(['email' => $email]);
        self::assertNotNull($account);

        return $account;
    }

    private function notify(Recipients $recipients): void
    {
        $this->service(MemberNotifier::class, MemberNotifier::class)
            ->notify(new NotificationContent(Category::Meeting, 'Réunion', 'Jeudi 20 h au local.'), $recipients);
    }

    /** Ces comptes, par ordre alphabétique, et aucun autre : le même résultat sur chacun des quatre canaux */
    private function assertReachedOnEveryChannel(string ...$emails): void
    {
        $mailed = $this->mailedAddresses();
        $rung = array_column($this->service(FakePushSender::class, FakePushSender::class)->sent, 'endpoint');
        $topics = array_merge(...array_column($this->service(MercureRecorder::class, MercureRecorder::class)->published, 'topics'));
        $centre = $this->service(NotificationRepository::class, NotificationRepository::class);

        self::assertSame($emails, $this->accountsWhere(static fn (User $account): bool => \in_array($account->getEmail(), $mailed, true)), 'email');
        self::assertSame($emails, $this->accountsWhere(static fn (User $account): bool => \in_array(self::phoneOf($account), $rung, true)), 'téléphone');
        self::assertSame($emails, $this->accountsWhere(static fn (User $account): bool => \in_array(RealtimeTopics::notifications($account), $topics, true)), 'direct');
        self::assertSame($emails, $this->accountsWhere(static fn (User $account): bool => [] !== $centre->latestFor($account)), 'centre de notifications');
    }

    /**
     * @param \Closure(User): bool $wasReached
     *
     * @return list<string> adresses, par ordre alphabétique
     */
    private function accountsWhere(\Closure $wasReached): array
    {
        $accounts = $this->service(UserRepository::class, UserRepository::class)->findBy([], ['email' => 'ASC']);

        return array_values(array_map(static fn (User $account): string => $account->getEmail(), array_filter($accounts, $wasReached)));
    }

    /** @return list<string> destinataires des emails de la dernière requête */
    private function mailedAddresses(): array
    {
        $addresses = [];
        foreach (self::getMailerMessages() as $message) {
            if ($message instanceof Email) {
                $addresses[] = ($message->getTo()[0] ?? null)?->getAddress() ?? '';
            }
        }

        return $addresses;
    }

    /** @return array<mixed> */
    private function notificationsExportedBy(string $email): array
    {
        $this->client->getCookieJar()->clear();
        $this->login($email, self::PASSWORD);
        $this->client->request('GET', '/api/me/export');
        self::assertResponseIsSuccessful();

        return (array) $this->json()['notifications'];
    }
}
