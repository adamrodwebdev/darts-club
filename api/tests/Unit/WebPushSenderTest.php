<?php

declare(strict_types=1);

/*
 * L'adresse du service est donnée ici : le test ne demande rien au réseau. PHP cherche une fonction dans
 * l'espace de noms de celui qui l'appelle avant de prendre la sienne.
 */

namespace Symfony\Component\HttpClient;

use App\Tests\Unit\WebPushSenderTest;

/** @return list<string>|false */
function gethostbynamel(string $hostname): array|false
{
    return WebPushSenderTest::SERVICE === $hostname ? [WebPushSenderTest::SERVICE_ADDRESS] : \gethostbynamel($hostname);
}

namespace App\Tests\Unit;

use App\Entity\PushSubscription;
use App\Entity\User;
use App\Notification\Push\PushEndpoint;
use App\Notification\Push\PushResult;
use App\Notification\Push\WebPushSender;
use App\ValueObject\EmailAddress;
use App\ValueObject\NewAccount;
use Minishlink\WebPush\VAPID;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Une notification est une seule requête, à l'adresse donnée par le navigateur, dans les limites de l'application. */
final class WebPushSenderTest extends TestCase
{
    public const SERVICE = 'fcm.googleapis.com';
    /** Une adresse publique, exigée par le client HTTP : le service simulé ne s'y connecte jamais */
    public const SERVICE_ADDRESS = '8.8.8.8';

    private const BROWSER_URL = 'https://'.self::SERVICE.'/fcm/send/appareil';

    /** @var list<array{url: string, limits: array<string, mixed>}> */
    private array $requests = [];

    public function testADeliveredMessageIsOneRequest(): void
    {
        $result = $this->send(new MockResponse('', ['http_code' => 201]));

        self::assertSame(PushResult::Sent, $result);
        $this->assertOneRequestWithinTheLimits();
    }

    public function testTheMessageOnlyGoesToTheAddressOfTheBrowser(): void
    {
        $this->send(
            new MockResponse('', ['http_code' => 307, 'response_headers' => ['location' => self::BROWSER_URL.'-2']]),
            new MockResponse('', ['http_code' => 201]),
        );

        $this->assertOneRequestWithinTheLimits();
    }

    public function testASubscriptionUnknownToTheServiceIsExpired(): void
    {
        $result = $this->send(new MockResponse('', ['http_code' => 410]));

        self::assertSame(PushResult::Expired, $result);
        $this->assertOneRequestWithinTheLimits();
    }

    private function send(MockResponse ...$answers): PushResult
    {
        $service = new MockHttpClient(
            /** @param array<string, mixed> $options */
            function (string $method, string $url, array $options) use (&$answers): MockResponse {
                $this->requests[] = ['url' => $url, 'limits' => array_intersect_key($options, ['max_redirects' => 0, 'timeout' => 0, 'max_duration' => 0])];

                return array_shift($answers) ?? new MockResponse('', ['http_code' => 500]);
            },
        );
        $application = self::keyPair();
        $browser = self::keyPair();
        $now = new \DateTimeImmutable('2026-10-15 12:00:00');
        $player = User::register(new NewAccount(EmailAddress::fromString('joueur@example.com')), 'empreinte', $now);
        $endpoint = new PushEndpoint(self::BROWSER_URL, $browser['public'], rtrim(base64_encode(str_repeat('a', 16)), '='));

        return (new WebPushSender($application['public'], $application['private'], 'mailto:bureau@example.com', $service, new NullLogger()))
            ->send(new PushSubscription($player, $endpoint, $now), '{"title":"Entraînement ce soir"}');
    }

    /** @return array{public: string, private: string} */
    private static function keyPair(): array
    {
        $keys = VAPID::createVapidKeys();
        if (!\is_string($keys['publicKey'] ?? null) || !\is_string($keys['privateKey'] ?? null)) {
            throw new \RuntimeException('Clés de test impossibles à créer.');
        }

        return ['public' => $keys['publicKey'], 'private' => $keys['privateKey']];
    }

    private function assertOneRequestWithinTheLimits(): void
    {
        self::assertSame([self::BROWSER_URL], array_column($this->requests, 'url'));
        self::assertEquals(['max_redirects' => 0, 'timeout' => 5, 'max_duration' => 10], $this->requests[0]['limits']);
    }
}
