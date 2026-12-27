<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;

/**
 * Chaque corps de requête lu dans un DTO est du JSON, seul format envoyé par le site. Ce test lit chaque
 * action de src : une nouvelle action qui n'impose pas ce format le fait échouer.
 */
final class PayloadFormatTest extends TestCase
{
    /** @return iterable<string, array{MapRequestPayload}> */
    public static function requestBodies(): iterable
    {
        $source = \dirname(__DIR__, 2).'/src';
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($source, \FilesystemIterator::SKIP_DOTS)) as $file) {
            if (!$file instanceof \SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }
            $class = 'App'.str_replace([$source, '/', '.php'], ['', '\\', ''], $file->getPathname());
            if (!class_exists($class)) {
                continue;
            }
            foreach ((new \ReflectionClass($class))->getMethods() as $method) {
                foreach ($method->getParameters() as $parameter) {
                    foreach ($parameter->getAttributes(MapRequestPayload::class) as $attribute) {
                        yield $class.'::'.$method->getName() => [$attribute->newInstance()];
                    }
                }
            }
        }
    }

    #[DataProvider('requestBodies')]
    public function testEveryRequestBodyIsJson(MapRequestPayload $body): void
    {
        self::assertSame('json', $body->acceptFormat, 'Un corps de requête a besoin de #[MapRequestPayload(acceptFormat: \'json\')]');
    }
}
