<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Dto\EmailRequest;
use App\Text\CleanTextDenormalizer;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Serializer\Normalizer\DenormalizerInterface;

final class CleanTextDenormalizerTest extends TestCase
{
    public function testOnlyTheFieldsOfTheFormArePassedOnAndClean(): void
    {
        self::assertSame(
            ['email' => 'ana@example.com'],
            self::passedOn(['email' => " ana@example.com\u{200B} ", 'autre' => ' x '], EmailRequest::class),
        );
    }

    public function testAListOfFormsKeepsItsItems(): void
    {
        self::assertSame(
            [['email' => 'ana@example.com'], ['email' => 'lima@example.com']],
            self::passedOn([['email' => ' ana@example.com'], ['email' => 'lima@example.com ']], EmailRequest::class.'[]'),
        );
    }

    /**
     * Ce que la porte des formulaires remet au sérialiseur.
     *
     * @param array<mixed> $body
     */
    private static function passedOn(array $body, string $type): mixed
    {
        $door = new CleanTextDenormalizer();
        $door->setDenormalizer(new class implements DenormalizerInterface {
            public function denormalize(mixed $data, string $type, ?string $format = null, array $context = []): mixed
            {
                return $data;
            }

            public function supportsDenormalization(mixed $data, string $type, ?string $format = null, array $context = []): bool
            {
                return true;
            }

            public function getSupportedTypes(?string $format): array
            {
                return ['*' => false];
            }
        });

        return $door->denormalize($body, $type, 'json');
    }
}
