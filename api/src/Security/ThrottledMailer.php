<?php

declare(strict_types=1);

namespace App\Security;

use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\RateLimiter\LimiterInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Emails demandés sans connexion (confirmation d'inscription, compte déjà existant, lien d'une réponse
 * sans compte, lien « mot de passe oublié »). Au plus 4 par jour vers une même adresse, pour que
 * personne ne soit inondé, et un nombre par jour pour chaque réserve (EmailReserve), pour que le quota
 * d'envoi reste aux adhérents. Au-delà, l'email n'est pas envoyé (journalisé) : la réponse HTTP ne
 * change pas, elle ne révèle donc rien.
 */
final class ThrottledMailer
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly RateLimiterFactoryInterface $visitorEmailRecipientLimiter,
        private readonly RateLimiterFactoryInterface $visitorEmailDailyLimiter,
        private readonly RateLimiterFactoryInterface $passwordLinkDailyLimiter,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** Un email peut-il partir maintenant vers cette adresse ? La question ne prend rien aux compteurs. */
    public function canSendTo(string $address, EmailReserve $reserve): bool
    {
        return self::hasRoom($this->addressCounter($address)) && self::hasRoom($this->reserveCounter($reserve));
    }

    public function send(Email $email, EmailReserve $reserve): void
    {
        // L'adresse d'abord : ses demandes en trop ne vident pas la réserve
        if (!$this->addressCounter(($email->getTo()[0] ?? null)?->getAddress() ?? '')->consume()->isAccepted()) {
            $this->logger->warning('Email non envoyé : déjà 4 aujourd\'hui pour cette adresse.');

            return;
        }
        if (!$this->reserveCounter($reserve)->consume()->isAccepted()) {
            $this->logger->error('Email non envoyé : réserve du jour épuisée ({reserve}).', ['reserve' => $reserve->name]);

            return;
        }

        $this->mailer->send($email);
    }

    /** Un seul compteur par adresse, quel que soit l'email */
    private function addressCounter(string $address): LimiterInterface
    {
        return $this->visitorEmailRecipientLimiter->create(mb_strtolower($address));
    }

    private function reserveCounter(EmailReserve $reserve): LimiterInterface
    {
        $limiter = match ($reserve) {
            EmailReserve::Visitors => $this->visitorEmailDailyLimiter,
            EmailReserve::PasswordLinks => $this->passwordLinkDailyLimiter,
        };

        return $limiter->create('all');
    }

    /** consume(0) lit un compteur sans rien y prendre ; isAccepted() répond alors toujours oui, d'où le reste */
    private static function hasRoom(LimiterInterface $counter): bool
    {
        return $counter->consume(0)->getRemainingTokens() > 0;
    }
}
