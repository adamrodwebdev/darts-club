<?php

declare(strict_types=1);

namespace App\Security;

/**
 * Réserve du jour où se prend un email demandé sans connexion (config/packages/rate_limiter.yaml).
 * Chacune a la sienne : une sorte d'email ne prend pas la place d'une autre.
 */
enum EmailReserve
{
    /** Confirmation d'inscription, compte déjà existant, lien d'une réponse sans compte : 80 par jour */
    case Visitors;

    /** Lien « mot de passe oublié », demandé par l'adhérent : 20 par jour */
    case PasswordLinks;
}
