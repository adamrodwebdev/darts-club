<?php

declare(strict_types=1);

namespace App\ClubEvent;

use App\Entity\ClubEvent;
use App\Entity\GuestResponse;
use App\Repository\GuestResponseRepository;
use App\Security\TokenGenerator;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Clock\ClockInterface;

/** Cas d'usage des réponses sans compte (page publique d'un événement). */
final class GuestResponses
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ClockInterface $clock,
        private readonly GuestResponseRepository $responses,
        private readonly GuestMailer $mailer,
        private readonly TokenGenerator $tokens,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * Enregistre la demande et envoie le lien de confirmation. Même effet visible
     * que l'adresse ait déjà répondu ou non : rien ne révèle qui participe.
     * Un nouveau lien remplace l'ancien : quand aucun email ne peut partir (envoi plafonné),
     * la demande est laissée de côté et le lien déjà reçu reste bon.
     */
    public function request(ClubEvent $event, GuestRequest $request): void
    {
        $now = $this->clock->now();
        $event->assertOpenToGuests($now);
        if (!$this->mailer->canSendLinkTo($request->email)) {
            $this->logger->warning('Réponse sans compte laissée de côté : plus d\'email possible aujourd\'hui vers cette adresse.');

            return;
        }

        $token = $this->tokens->urlSafe(32);
        $response = $event->requestGuestResponse($request, GuestResponse::hashToken($token), $now);
        $this->em->persist($response);
        $this->em->flush();

        $this->mailer->sendLink($response, $token);
    }

    public function find(string $token): ?GuestResponse
    {
        return $this->responses->findByToken($token);
    }

    public function confirm(GuestResponse $response): void
    {
        $response->getEvent()->confirmGuestResponse($response, $this->clock->now());
        $this->em->flush();
    }

    public function change(GuestResponse $response, Attendance $answer): void
    {
        $response->getEvent()->changeGuestAnswer($response, $answer, $this->clock->now());
        $this->em->flush();
    }

    public function cancel(GuestResponse $response): void
    {
        $response->getEvent()->removeGuestResponse($response, $this->clock->now());
        $this->em->flush();
    }

    public function purge(): int
    {
        return $this->responses->purge($this->clock->now());
    }
}
