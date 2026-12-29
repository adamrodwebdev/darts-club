<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Entity\User;
use App\Enum\Role;
use App\Preference\Language;
use App\ValueObject\EmailAddress;
use App\ValueObject\NewAccount;
use App\ValueObject\PhoneNumber;
use PHPUnit\Framework\TestCase;

final class UserTest extends TestCase
{
    public function testARegisteredUserWaitsForConfirmationThenApproval(): void
    {
        $user = User::register(new NewAccount(EmailAddress::fromString(' Bob@Example.COM '), PhoneNumber::fromInput('06 12 34 56 78')), 'hash', new \DateTimeImmutable('2026-10-15 12:00'));

        self::assertSame('bob@example.com', $user->getEmail());
        self::assertSame('+33612345678', $user->getPhone());
        self::assertFalse($user->isVerified());
        self::assertSame(['ROLE_USER'], $user->getRoles(), 'Son compte seulement, pas l\'espace membres');

        $user->markVerified();
        self::assertSame(['ROLE_USER'], $user->getRoles(), 'Adresse confirmée : le bureau valide encore');
        $user->approve(new \DateTimeImmutable('2026-10-16 09:00'));
        self::assertSame([Role::Member->value], $user->getRoles());
    }

    public function testTheClubWritesToAnActiveAccountThatTheBoardAccepted(): void
    {
        $now = new \DateTimeImmutable('2026-10-15 12:00');
        $user = User::register(new NewAccount(EmailAddress::fromString('bob@example.com')), 'hash', $now);
        self::assertFalse($user->receivesClubMessages(), 'Adresse à confirmer');
        $user->markVerified();
        self::assertFalse($user->receivesClubMessages(), 'Compte à accepter');
        $user->approve($now);
        self::assertTrue($user->receivesClubMessages());
        $user->suspend('Départ du club', $now);
        self::assertFalse($user->receivesClubMessages(), 'Compte suspendu');
    }

    public function testARoleOnTheBoardIsWorthTheAcceptance(): void
    {
        $user = User::registerViaOAuth(EmailAddress::fromString('bob@example.com'), Language::French, new \DateTimeImmutable('2026-10-15 12:00'));
        self::assertFalse($user->receivesClubMessages());

        $user->grantRole(Role::Secretary);

        self::assertTrue($user->receivesClubMessages());
    }

    public function testOAuthUserIsVerifiedWithoutPassword(): void
    {
        $user = User::registerViaOAuth(EmailAddress::fromString('bob@example.com'), Language::French, new \DateTimeImmutable('2026-10-15 12:00'));

        self::assertTrue($user->isVerified());
        self::assertSame('', $user->getPassword());
    }

    public function testRolesCanBeGrantedAndRevokedButMemberIsPermanent(): void
    {
        $user = User::registerViaOAuth(EmailAddress::fromString('bob@example.com'), Language::French, new \DateTimeImmutable('2026-10-15 12:00'));
        $user->approve(new \DateTimeImmutable('2026-10-16 09:00'));

        $user->grantRole(Role::Treasurer);
        $user->grantRole(Role::Treasurer);
        self::assertSame([Role::Treasurer->value, Role::Member->value], $user->getRoles());

        $user->revokeRole(Role::Treasurer);
        $user->revokeRole(Role::Member);
        self::assertSame([Role::Member->value], $user->getRoles());
        self::assertTrue($user->hasRole(Role::Member));
    }

    public function testInvalidEmailIsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        EmailAddress::fromString('not-an-email');
    }

    public function testInvalidPhoneIsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        PhoneNumber::fromInput('123');
    }

    public function testInternationalPhoneKeepsItsCountryCode(): void
    {
        self::assertSame('+32470123456', (string) PhoneNumber::fromInput('+32 470 12 34 56'));
    }
}
