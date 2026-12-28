<?php

declare(strict_types=1);

namespace App\Dto;

use App\Text\Secret;
use App\Validator\PasswordPolicy;
use Misd\PhoneNumberBundle\Validator\Constraints\PhoneNumber;
use Symfony\Component\Validator\Constraints as Assert;

final class Registration
{
    public function __construct(
        // Dans cet ordre : la longueur d'abord, la forme de l'adresse ensuite
        #[Assert\Sequentially([
            new Assert\NotBlank(),
            new Assert\Length(max: 180),
            new Assert\Email(mode: Assert\Email::VALIDATION_MODE_STRICT),
        ])]
        public readonly string $email = '',

        #[PasswordPolicy]
        #[\SensitiveParameter]
        #[Secret]
        public readonly string $password = '',

        #[PhoneNumber(defaultRegion: 'FR')]
        #[Assert\Length(max: 30)]
        public readonly ?string $phone = null,
    ) {
    }
}
