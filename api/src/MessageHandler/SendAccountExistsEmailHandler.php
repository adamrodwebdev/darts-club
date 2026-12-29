<?php

declare(strict_types=1);

namespace App\MessageHandler;

use App\Message\SendAccountExistsEmail;
use App\Repository\UserRepository;
use App\Security\EmailReserve;
use App\Security\ThrottledMailer;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Messenger\Attribute\AsMessageHandler;
use Symfony\Contracts\Translation\TranslatorInterface;

#[AsMessageHandler]
final class SendAccountExistsEmailHandler
{
    public function __construct(
        private readonly UserRepository $users,
        private readonly ThrottledMailer $mailer,
        private readonly TranslatorInterface $translator,
        #[Autowire('%env(FRONTEND_URL)%')]
        private readonly string $frontendUrl,
    ) {
    }

    public function __invoke(SendAccountExistsEmail $message): void
    {
        $user = $this->users->find($message->userId);
        if (null === $user) {
            return;
        }

        $this->mailer->send((new TemplatedEmail())
            ->to($user->getEmail())
            ->locale($user->language()->value)
            ->subject($this->translator->trans('account_exists.subject', [], 'emails', $user->language()->value))
            ->htmlTemplate('emails/account_exists.html.twig')
            ->textTemplate('emails/account_exists.txt.twig')
            ->context(['loginUrl' => rtrim($this->frontendUrl, '/').'/connexion']), EmailReserve::Visitors);
    }
}
