<?php
declare(strict_types=1);
require_once __DIR__ . '/DatabaseSessionHandler.php';

final class WebSession
{
    public const LIFETIME = 43200;
    public const REMEMBER_LIFETIME = 2592000;
    public const REMEMBER_COOKIE = 'adamrms_remember';
    public static function cookieOptions(int $expires): array
    {
        global $CONFIG;
        return ['expires' => $expires, 'path' => '/', 'secure' =>
            parse_url($CONFIG['ROOTURL'], PHP_URL_SCHEME) === 'https' || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
            'httponly' => true, 'samesite' => 'Lax'];
    }
    public static function start(): void
    {
        ini_set('session.gc_maxlifetime', (string)self::LIFETIME);
        ini_set('session.gc_probability', '1');
        ini_set('session.gc_divisor', '100');
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.use_trans_sid', '0');
        $cookie = self::cookieOptions(0);
        unset($cookie['expires']);
        session_set_cookie_params($cookie + ['lifetime' => self::LIFETIME]);
        $db = new PDO('mysql:host=' . getenv('DB_HOSTNAME') . ';port=' . (getenv('DB_PORT') ?: 3306) . ';dbname=' . getenv('DB_DATABASE') . ';charset=utf8mb4',
            getenv('DB_USERNAME'), getenv('DB_PASSWORD'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        session_set_save_handler(new DatabaseSessionHandler($db), true);
        if (!session_start()) throw new RuntimeException('Could not start session');
    }
    public static function trustedProxy(string $ip): bool
    {
        foreach (explode(',', getenv('AUTH_TRUSTED_PROXIES') ?: '') as $network) {
            $parts = explode('/', trim($network));
            $address = @inet_pton($parts[0]); $candidate = @inet_pton($ip);
            if ($address === false || $candidate === false || strlen($address) !== strlen($candidate)) continue;
            $bits = isset($parts[1]) && ctype_digit($parts[1]) ? (int)$parts[1] : strlen($address)*8;
            if ($bits < 0 || $bits > strlen($address)*8) continue;
            $bytes = intdiv($bits, 8); $remainder = $bits % 8;
            if (substr($address, 0, $bytes) === substr($candidate, 0, $bytes) &&
                (!$remainder || ((ord($address[$bytes]) ^ ord($candidate[$bytes])) & (255 << (8-$remainder))) === 0)) return true;
        }
        return false;
    }
    public static function clientIp(): string
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        if (!self::trustedProxy($ip)) return $ip;
        $chain = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? ''));
        foreach (array_reverse($chain) as $forwarded) {
            if (!self::trustedProxy($ip)) break;
            $forwarded = trim($forwarded);
            if (!filter_var($forwarded, FILTER_VALIDATE_IP)) break;
            $ip = $forwarded;
        }
        return $ip;
    }
    public static function csrfTokens(): array
    {
        $tokens = [];
        foreach (['channelPlanning', 'roomPlanning', 'taskPlanning', 'taskTickSettings', 'shoppingLists', 'shiftPlanning', 'planningFiles', 'instanceUserAccounts', 'projectOperations'] as $feature) {
            $key = $feature . 'Csrf';
            $_SESSION[$key] ??= bin2hex(random_bytes(32));
            $tokens[$feature] = $_SESSION[$key];
        }
        return $tokens;
    }
    public static function credentialHash(array $user): string
    {
        return hash('sha256', implode(':', [$user['users_password'] ?? '', $user['users_salty1'] ?? '', $user['users_salty2'] ?? '', $user['users_hash'] ?? '']));
    }
    public static function sameOrigin(): bool
    {
        // Browsers send Origin on POST; non-browser/mobile clients remain compatible.
        if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') return false;
        if (!isset($_SERVER['HTTP_ORIGIN'])) return true;
        global $CONFIG;
        $root = parse_url($CONFIG['ROOTURL']); $origin = parse_url($_SERVER['HTTP_ORIGIN']);
        return $root && $origin && isset($root['host'], $origin['host']) &&
            strtolower($origin['host']) === strtolower($root['host']) &&
            ($origin['scheme'] ?? '') === ($root['scheme'] ?? '') &&
            ($origin['port'] ?? (($origin['scheme'] ?? '') === 'https' ? 443 : 80)) === ($root['port'] ?? (($root['scheme'] ?? '') === 'https' ? 443 : 80));
    }
}
