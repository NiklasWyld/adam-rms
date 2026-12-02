<?php
require_once __DIR__ . '/../apiHeadSecure.php';
// CSRF values are readable only by the same origin; never offer them through wildcard CORS.
header_remove('Access-Control-Allow-Origin');
finish(true, null, ['user' => (int)$AUTH->data['users_userid'],
    'instance' => (int)($AUTH->data['instance']['instances_id'] ?? 0),
    'nonce' => $_SESSION['authNonce'] ?? '', 'tokenId' => (int)$AUTH->data['authTokens_id'], 'csrf' => WebSession::csrfTokens()]);
