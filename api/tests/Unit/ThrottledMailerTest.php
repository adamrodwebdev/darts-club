<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Security\EmailReserve;
use App\Security\ThrottledMailer;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;

/** Emails demandés sans connexion : deux par adresse, trois pour les visiteurs et un lien de mot de passe, ici. */
final class ThrottledMailerTest extends TestCase
{
    /** @var \ArrayObject<int, RawMessage> emails partis */
    private \ArrayObject $sent;

    private ThrottledMailer $mailer;

    protected function setUp(): void
    {
        $this->sent = new \ArrayObject();
        $this->mailer = new ThrottledMailer(
            new class($this->sent) implements MailerInterface {
                /** @param \ArrayObject<int, RawMessage> $sent */
                public function __construct(private readonly \ArrayObject $sent)
                {
                }

                public function send(RawMessage $message, ?Envelope $envelope = null): void
                {
                    $this->sent->append($message);
                }
            },
            self::counter('sliding_window', 2),
            self::counter('fixed_window', 3),
            self::counter('fixed_window', 1),
            new NullLogger(),
        );
    }

    public function testAskingWhetherAnEmailCanLeaveTakesNothing(): void
    {
        for ($question = 1; $question <= 10; ++$question) {
            self::assertTrue($this->mailer->canSendTo('zoe@example.net', EmailReserve::Visitors));
        }

        $this->send('zoe@example.net', EmailReserve::Visitors);
        self::assertCount(1, $this->sent);
    }

    public function testAnAddressThatHadItsEmailsOfTheDayGetsNoOther(): void
    {
        $this->send('zoe@example.net', EmailReserve::Visitors);
        $this->send('Zoe@Example.net', EmailReserve::Visitors);

        self::assertFalse($this->mailer->canSendTo('ZOE@example.net', EmailReserve::Visitors));
        self::assertFalse($this->mailer->canSendTo('zoe@example.net', EmailReserve::PasswordLinks), 'Un seul compte par adresse, quel que soit l\'email');
        self::assertTrue($this->mailer->canSendTo('max@example.net', EmailReserve::Visitors));

        $this->send('zoe@example.net', EmailReserve::Visitors);
        self::assertCount(2, $this->sent);
    }

    public function testTheExtraRequestsOfOneAddressLeaveTheReserveToTheOthers(): void
    {
        for ($request = 1; $request <= 5; ++$request) {
            $this->send('zoe@example.net', EmailReserve::Visitors);
        }

        $this->send('max@example.net', EmailReserve::Visitors);
        self::assertCount(3, $this->sent, 'Deux pour la première adresse, un pour la seconde');
    }

    public function testAnEmptyReserveStopsItsOwnEmailsOnly(): void
    {
        foreach (['ana', 'bob', 'eve'] as $visitor) {
            $this->send($visitor.'@example.net', EmailReserve::Visitors);
        }

        self::assertFalse($this->mailer->canSendTo('zoe@example.net', EmailReserve::Visitors));
        self::assertTrue($this->mailer->canSendTo('zoe@example.net', EmailReserve::PasswordLinks));

        $this->send('zoe@example.net', EmailReserve::PasswordLinks);
        self::assertCount(4, $this->sent);
        self::assertFalse($this->mailer->canSendTo('max@example.net', EmailReserve::PasswordLinks));
    }

    private function send(string $address, EmailReserve $reserve): void
    {
        $this->mailer->send((new Email())->to($address)->subject('Test')->text('Test'), $reserve);
    }

    /** @param 'fixed_window'|'sliding_window' $policy */
    private static function counter(string $policy, int $limit): RateLimiterFactory
    {
        return new RateLimiterFactory(['id' => $policy.$limit, 'policy' => $policy, 'limit' => $limit, 'interval' => '1 day'], new InMemoryStorage());
    }
}
