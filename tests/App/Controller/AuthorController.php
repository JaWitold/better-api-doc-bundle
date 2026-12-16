<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Controller;

use JaWitold\BetterApiDocBundle\Tests\App\Model\Author;
use JaWitold\BetterApiDocBundle\Tests\App\Model\Book;
use JaWitold\BetterApiDocBundle\Tests\App\Model\BookFormat;
use Nelmio\ApiDocBundle\Attribute\Model;
use OpenApi\Attributes as OA;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

#[OA\Tag(name: 'Authors')]
class AuthorController extends AbstractController
{
    #[OA\Get(summary: 'List authors')]
    #[OA\Response(response: 200, description: 'Authors by name', content: new OA\JsonContent(type: 'array', items: new OA\Items(ref: new Model(type: Author::class))))]
    #[Route('/v1/authors', name: 'author_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        return $this->json([new Author(1, 'Ursula K. Le Guin'), new Author(2, 'Stanisław Lem')]);
    }

    #[OA\Get(summary: 'Get an author')]
    #[OA\Response(response: 200, description: 'The author', content: new Model(type: Author::class))]
    #[Route('/v1/authors/{id}', name: 'author_get', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function get(int $id): JsonResponse
    {
        return $this->json(new Author($id, 'Ursula K. Le Guin'));
    }

    #[OA\Get(summary: 'List books by an author')]
    #[OA\Response(response: 200, description: 'Books, newest first', content: new OA\JsonContent(type: 'array', items: new OA\Items(ref: new Model(type: Book::class))))]
    #[OA\Tag(name: 'Books')]
    #[Route('/v1/authors/{id}/books', name: 'author_books', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function books(int $id): JsonResponse
    {
        return $this->json([new Book(1, 'The Left Hand of Darkness', new Author($id, 'Ursula K. Le Guin'), 1499, BookFormat::Paperback, new \DateTimeImmutable('1969-03-01'), ['sci-fi', 'classic'])]);
    }
}
