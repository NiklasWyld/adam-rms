<?php
declare(strict_types=1);
require_once __DIR__ . '/../../src/common/libs/Auth/WebSession.php';
function check(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
$CONFIG = ['ROOTURL' => 'https://rms.example.test'];
$_SERVER = ['REMOTE_ADDR' => '192.0.2.1', 'HTTP_X_FORWARDED_FOR' => '198.51.100.8', 'HTTP_CF_CONNECTING_IP' => '203.0.113.8'];
putenv('AUTH_TRUSTED_PROXIES=');
check(WebSession::clientIp() === '192.0.2.1', 'Untrusted headers changed the network identity');
$options = WebSession::cookieOptions(time() + 43200);
check($options['secure'] && $options['httponly'] && $options['samesite'] === 'Lax', 'TLS termination lost secure cookie flags');
putenv('AUTH_TRUSTED_PROXIES=192.0.2.0/24,198.51.100.0/24');
$_SERVER['HTTP_X_FORWARDED_FOR'] = '203.0.113.20, 198.51.100.8';
check(WebSession::clientIp() === '203.0.113.20', 'Trusted proxy chain was parsed incorrectly');
$_SERVER['HTTP_X_FORWARDED_FOR'] = '1.1.1.1, 203.0.113.20, 198.51.100.8';
check(WebSession::clientIp() === '203.0.113.20', 'Spoofed leftmost address was trusted');
putenv('AUTH_TRUSTED_PROXIES=2001:db8:1::/48');
$_SERVER = ['REMOTE_ADDR' => '2001:db8:1::9', 'HTTP_X_FORWARDED_FOR' => '2001:db8:2::9'];
check(WebSession::clientIp() === '2001:db8:2::9', 'IPv6 proxy CIDR was parsed incorrectly');
$_SERVER['HTTP_ORIGIN'] = 'https://rms.example.test:443';
check(WebSession::sameOrigin(), 'Equivalent HTTPS origin was rejected');
$_SERVER['HTTP_ORIGIN'] = 'http://rms.example.test';
check(!WebSession::sameOrigin(), 'Insecure origin was accepted');
$_SERVER['HTTP_ORIGIN'] = 'https://rms.example.test.attacker.test';
check(!WebSession::sameOrigin(), 'Foreign origin was accepted');
echo "Session cookie and proxy policy passed\n";
