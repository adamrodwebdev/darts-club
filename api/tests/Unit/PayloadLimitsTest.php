<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Dto\Registration;
use App\Entity\ClubEvent;
use App\Text\PlainText;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Validation;

/**
 * Règle du 2026-11-09 : chaque texte reçu a une longueur maximale vérifiée dans le code, chaque
 * liste un nombre maximal d'éléments. Ce test lit chaque DTO de requête (src/Dto) : un nouveau
 * champ sans borne le fait échouer.
 */
final class PayloadLimitsTest extends TestCase
{
    /** Contraintes qui bornent déjà un texte : un choix fermé, une valeur imposée, un identifiant, une date */
    private const BOUNDED_FORMATS = [Assert\Choice::class, Assert\EqualTo::class, Assert\Uuid::class, Assert\Date::class];

    /** @return iterable<string, array{\ReflectionProperty}> */
    public static function textAndListFields(): iterable
    {
        foreach (glob(__DIR__.'/../../src/Dto/*.php') ?: [] as $file) {
            $class = 'App\\Dto\\'.basename($file, '.php');
            if (!class_exists($class)) {
                continue;
            }
            foreach ((new \ReflectionClass($class))->getProperties() as $property) {
                $type = $property->getType();
                if ($type instanceof \ReflectionNamedType && \in_array($type->getName(), ['string', 'array'], true)) {
                    yield $class.'::$'.$property->getName() => [$property];
                }
            }
        }
    }

    #[DataProvider('textAndListFields')]
    public function testEveryTextAndListOfARequestHasAMaximum(\ReflectionProperty $property): void
    {
        $type = $property->getType();
        self::assertInstanceOf(\ReflectionNamedType::class, $type);

        if ('array' === $type->getName()) {
            self::assertTrue($this->hasMaximum($property, Assert\Count::class) || $this->isClosedCollection($property), 'Une liste reçue a besoin de #[Assert\Count(max: …)] (ou d\'une Collection fermée)');

            return;
        }
        $bounded = array_filter(self::BOUNDED_FORMATS, static fn (string $constraint): bool => [] !== $property->getAttributes($constraint));
        self::assertTrue([] !== $bounded || $this->hasMaximum($property, Assert\Length::class), 'Un texte reçu a besoin de #[Assert\Length(max: …)] (ou d\'un format fermé : Choice, Uuid, Date)');
    }

    /** Au-delà de PlainText::MAX_BYTES un texte n'est plus nettoyé : sa longueur doit alors le faire refuser */
    public function testNoFieldAcceptsATextTooLongToBeCleaned(): void
    {
        $longest = ClubEvent::SUMMARY_MAX;
        foreach (self::textAndListFields() as [$property]) {
            $longest = max([$longest, ...$this->maximums($property, Assert\Length::class)]);
        }

        self::assertLessThan(PlainText::MAX_BYTES, 4 * $longest, 'Un caractère tient en quatre octets au plus');
    }

    /** Au-delà de PlainText::MAX_BYTES comme en deçà : la longueur suffit à refuser, la forme n'est plus lue */
    public function testATooLongAddressIsRefusedForItsLengthAlone(): void
    {
        $validator = Validation::createValidatorBuilder()->enableAttributeMapping()->getValidator();

        foreach ([181, PlainText::MAX_BYTES + 1] as $length) {
            $reasons = [];
            foreach ($validator->validatePropertyValue(Registration::class, 'email', str_repeat('a', $length)) as $violation) {
                $reasons[] = $violation->getCode();
            }
            self::assertSame([Assert\Length::TOO_LONG_ERROR], $reasons);
        }
    }

    /** @param class-string<Assert\Length|Assert\Count> $constraint */
    private function hasMaximum(\ReflectionProperty $property, string $constraint): bool
    {
        return [] !== $this->maximums($property, $constraint);
    }

    /**
     * Maximums posés sur un champ, directement ou dans une contrainte composée (PasswordPolicy
     * contient Length(max: 4096), Sequentially des règles à suivre dans l'ordre).
     *
     * @param class-string<Assert\Length|Assert\Count> $constraint
     *
     * @return list<int>
     */
    private function maximums(\ReflectionProperty $property, string $constraint): array
    {
        $maximums = [];
        foreach ($property->getAttributes() as $attribute) {
            $instance = $attribute->newInstance();
            $parts = $instance instanceof Assert\Compound || $instance instanceof Assert\Sequentially ? $instance->constraints : $instance;
            foreach (\is_array($parts) ? $parts : [$parts] as $part) {
                if ($part instanceof $constraint && null !== $part->max) {
                    $maximums[] = $part->max;
                }
            }
        }

        return $maximums;
    }

    /** Une Collection sans champ supplémentaire a un nombre d'éléments fixé */
    private function isClosedCollection(\ReflectionProperty $property): bool
    {
        foreach ($property->getAttributes(Assert\Collection::class) as $attribute) {
            if (!$attribute->newInstance()->allowExtraFields) {
                return true;
            }
        }

        return false;
    }
}
