<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Controller;

use OpenApi\Attributes as OA;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Has no tag on purpose: Swagger UI lists such endpoints under "default".
 */
class StatusController extends AbstractController
{
    #[OA\Get(summary: 'Check that the API is up')]
    #[OA\Response(response: 200, description: 'The API is up', content: new OA\JsonContent(properties: [new OA\Property(property: 'status', type: 'string', example: 'ok')], type: 'object'))]
    #[Route('/v1/status', name: 'status', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        return $this->json(['status' => 'ok']);
    }
}
