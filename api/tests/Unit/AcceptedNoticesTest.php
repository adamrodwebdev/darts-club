<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Un avis de sécurité accepté pour un temps (config.audit.ignore, dans composer.json) dit son dernier jour. Composer
 * l'ignorerait pour toujours : ce test le refuse dès le lendemain, et lit pour cela la vraie date.
 */
final class AcceptedNoticesTest extends TestCase
{
    private const LAST_DAY = '/^Accepté jusqu’au (\d{4}-\d{2}-\d{2})\b/u';

    public function testNoAcceptedNoticeIsPastItsLastDay(): void
    {
        $today = (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Paris')))->format('Y-m-d');

        self::assertSame([], self::refusedOn($today, self::acceptedNotices()), 'Avis arrivés à leur dernier jour, ou sans dernier jour : mettre leur paquet à jour, puis les retirer de config.audit.ignore');
    }

    /** @return iterable<string, array{string, string, list<string>}> */
    public static function days(): iterable
    {
        $reason = 'Accepté jusqu’au 2027-01-04, jour où sa réparation aura sept jours.';
        yield 'la veille' => [$reason, '2027-01-03', []];
        yield 'le dernier jour' => [$reason, '2027-01-04', []];
        yield 'le lendemain' => [$reason, '2027-01-05', ['GHSA-exemple']];
        yield 'sans dernier jour' => ['Sans effet ici.', '2027-01-03', ['GHSA-exemple']];
    }

    /** @param list<string> $refused */
    #[DataProvider('days')]
    public function testANoticeIsAcceptedUntilItsLastDay(string $reason, string $day, array $refused): void
    {
        self::assertSame($refused, self::refusedOn($day, ['GHSA-exemple' => $reason]));
    }

    /**
     * @param array<string, string> $notices raison de chaque avis accepté
     *
     * @return list<string> avis refusés ce jour-là
     */
    private static function refusedOn(string $day, array $notices): array
    {
        $refused = [];
        foreach ($notices as $notice => $reason) {
            if (1 !== preg_match(self::LAST_DAY, $reason, $lastDay) || $day > $lastDay[1]) {
                $refused[] = $notice;
            }
        }

        return $refused;
    }

    /** @return array<string, string> raison de chaque avis accepté, vide pour un avis écrit sans raison */
    private static function acceptedNotices(): array
    {
        $accepted = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/composer.json'), true, 512, \JSON_THROW_ON_ERROR);
        foreach (['config', 'audit', 'ignore'] as $key) {
            $accepted = \is_array($accepted) ? $accepted[$key] ?? [] : [];
        }
        $reasons = [];
        foreach (\is_array($accepted) ? $accepted : [] as $notice => $reason) {
            $reasons['avis '.$notice] = \is_string($notice) && \is_string($reason) ? $reason : '';
        }

        return $reasons;
    }
}
