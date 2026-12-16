<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

class Book
{
    /**
     * @param list<string> $tags
     */
    public function __construct(
        public readonly int $id,
        public readonly string $title,
        public readonly Author $author,
        public readonly int $priceInCents,
        public readonly BookFormat $format,
        public readonly \DateTimeImmutable|null $publishedOn = null,
        public readonly array $tags = [],
    ) {}
}
