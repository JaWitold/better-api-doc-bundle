<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

use Symfony\Component\Validator\Constraints as Assert;

class BookInput
{
    /**
     * @param list<string> $tags
     */
    public function __construct(
        #[Assert\Length(min: 1, max: 120)] public readonly string $title,
        public readonly int $authorId,
        #[Assert\Range(min: 0, max: 100_000)] public readonly int $priceInCents,
        public readonly BookFormat $format = BookFormat::Paperback,
        public readonly array $tags = [],
    ) {}
}
