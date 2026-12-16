<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Controller;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Stands in for LexikJWTAuthenticationBundle. The tokens are unsigned and nothing checks them.
 */
class SignInController
{
    #[Route('/login', methods: ['POST'])]
    public function signIn(Request $request): JsonResponse
    {
        $credentials = $request->getPayload();

        return 'demo' === $credentials->get('username') && 'demo' === $credentials->get('password')
            ? new JsonResponse(['token' => $this->token()])
            : new JsonResponse(['code' => 401, 'message' => 'Invalid credentials.'], 401);
    }

    #[Route('/token', methods: ['POST'])]
    public function renew(Request $request): JsonResponse
    {
        return str_starts_with((string) $request->headers->get('Authorization'), 'Bearer ')
            ? new JsonResponse(['token' => $this->token()])
            : new JsonResponse(['code' => 401, 'message' => 'Invalid token.'], 401);
    }

    private function token(): string
    {
        $encode = static fn (array $part): string => rtrim(strtr(base64_encode(json_encode($part, JSON_THROW_ON_ERROR)), '+/', '-_'), '=');

        return $encode(['alg' => 'none']) . '.' . $encode(['sub' => 'demo', 'exp' => time() + 3600]) . '.';
    }
}
