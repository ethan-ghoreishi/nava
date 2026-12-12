<?php
// Nava receiver. One file on the NAS web share (web/nava/nava.php). It keeps two
// append-only logs, split by month, in a folder OUTSIDE the web root, so nothing
// it stores can be fetched as a static file:
//
//   ws-YYYY-MM.jsonl   Web Scrobbler scrobbles and ♥ (what Nava reads)
//   np-YYYY-MM.jsonl   Web Scrobbler now-playing / paused / resumed (archive only)
//   app-YYYY-MM.jsonl  everything authored in Nava, from any device
//   now.json           the latest now-playing line
//
// Nothing is ever edited or deleted. Two ways in:
//   POST ?k=<scrobble token>          Web Scrobbler's webhook (it can't send headers).
//                                     Write-only; the token is derived from the app token.
//   X-Nava-Token: <app token> header  Nava itself: read both logs from a cursor, push events.
//
// Config lives beside this file in nava-config.php (made by scripts/deploy-nas.sh,
// never committed):  <?php return ['token' => '...', 'base' => '/volume1/nava-data'];
declare(strict_types=1);

const VERSION = 2;
const MAX_WEBHOOK = 262144;   // one webhook body
const MAX_PUSH = 1048576;     // one push of Nava events
const MAX_EVENT = 32768;      // one Nava event, encoded
const MAX_FILE = 268435456;   // one monthly log: a runaway sender can't fill the disk
const READ_BYTES = 2097152;   // lines returned per read, roughly

$cfgFile = __DIR__ . '/nava-config.php';
$cfg = is_file($cfgFile) ? (include $cfgFile) : [];
if (!is_array($cfg)) {
  $cfg = [];
}
$TOKEN = (string) ($cfg['token'] ?? '');
$BASE = rtrim((string) ($cfg['base'] ?? '/volume1/nava-data'), '/');
$ORIGINS = $cfg['origins'] ?? [
  'https://ethan-ghoreishi.github.io',
  'http://localhost:5491',
  'http://127.0.0.1:4491',
];

function token_set(string $token): bool {
  return strlen($token) >= 16;
}

/** The webhook's write-only token. Nava computes the same value to show the webhook URL. */
function scrobble_token(string $token): string {
  return substr(hash('sha256', 'nava-scrobble:' . $token), 0, 24);
}

function now_ms(): int {
  return (int) floor(microtime(true) * 1000);
}

function reply(int $code, array $payload): void {
  http_response_code($code);
  echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  exit;
}

/** App-facing failures are sent as HTTP 200 with ok:false: DSM's nginx replaces error bodies and drops CORS headers. */
function fail(string $error, array $extra = []): void {
  reply(200, ['ok' => false, 'error' => $error] + $extra);
}

function encode(array $value): string {
  return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
}

function read_body(int $max): ?string {
  if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $max) {
    return null;
  }
  $raw = file_get_contents('php://input', false, null, 0, $max + 1);
  return ($raw === false || strlen($raw) > $max) ? null : $raw;
}

function writable(string $base): bool {
  return ($base === '/volume1/nava-data' || PHP_SAPI === 'cli-server')
    && !is_link($base) && is_dir($base) && is_readable($base) && is_writable($base);
}

/**
 * Append complete lines to this month's log under an exclusive lock. A line torn by an
 * earlier crash is closed off first, so it can only ever become one unreadable line.
 */
function append(string $base, string $kind, string $lines): bool {
  if (!writable($base)) {
    return false;
  }
  $path = "$base/$kind-" . gmdate('Y-m') . '.jsonl';
  if (is_link($path) || (file_exists($path) && !is_file($path))) return false;
  $fh = @fopen($path, 'c+b');
  if (!$fh) {
    return false;
  }
  $ok = false;
  if (flock($fh, LOCK_EX)) {
    if (fseek($fh, 0, SEEK_END) !== 0 || ($size = ftell($fh)) === false) return false;
    if ($size > 0) {
      if (fseek($fh, -1, SEEK_END) !== 0) return false;
      if (fread($fh, 1) !== "\n") {
        $lines = "\n" . $lines;
      }
      if (fseek($fh, 0, SEEK_END) !== 0) return false;
    }
    if ($size + strlen($lines) <= MAX_FILE) {
      $ok = fwrite($fh, $lines) === strlen($lines) && fflush($fh) && (!function_exists('fsync') || fsync($fh));
    }
    flock($fh, LOCK_UN);
  }
  fclose($fh);
  return $ok;
}

function write_atomic(string $file, string $body): bool {
  $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
  $fh = @fopen($tmp, 'xb');
  if (!$fh) return false;
  $ok = fwrite($fh, $body) === strlen($body) && fflush($fh);
  fclose($fh);
  if ($ok && @rename($tmp, $file)) return true;
  @unlink($tmp);
  return false;
}

/** Monthly files of one log, oldest first: ['2026-12' => path, ...]. */
function months(string $base, string $kind): array {
  $out = [];
  if (!writable($base)) fail('data folder unavailable');
  $paths = glob("$base/$kind-*.jsonl");
  if ($paths === false) fail('cannot list logs');
  foreach ($paths as $path) {
    if (preg_match('/^' . $kind . '-(\d{4}-\d{2})\.jsonl$/D', basename($path), $m)) {
      if (is_link($path) || !is_file($path)) fail('invalid log file');
      $out[$m[1]] = $path;
    }
  }
  ksort($out);
  return $out;
}

/**
 * Lines after a cursor ("YYYY-MM:byte offset"; empty = from the start). Each item's
 * `id` is its own position, so it is stable for ever. A line without its newline in
 * the newest file may still be being written: reading stops before it.
 */
function read_log(string $base, string $kind, string $from): array {
  $files = months($base, $kind);
  [$fromMonth, $fromOff] = array_pad(explode(':', $from, 2), 2, '0');
  if ($from !== '' && !isset($files[$fromMonth])) fail('missing log month, check NAS backup');
  $newest = array_key_last($files);
  $items = [];
  $skipped = 0;
  $bytes = 0;
  $next = $from;
  foreach ($files as $month => $path) {
    if ($from !== '' && strcmp($month, $fromMonth) < 0) {
      continue;
    }
    $off = ($month === $fromMonth) ? max(0, (int) $fromOff) : 0;
    $fh = @fopen($path, 'rb');
    if (!$fh || !flock($fh, LOCK_SH)) fail('cannot read log');
    if ($off && (fseek($fh, $off - 1) !== 0 || fread($fh, 1) !== "\n")) {
      fail('log changed, check NAS backup');
    }
    while (($line = fgets($fh)) !== false) {
      if (substr($line, -1) !== "\n" && $month === $newest) {
        return ['items' => $items, 'next' => "$month:$off", 'more' => false, 'skipped' => $skipped, 'torn' => true];
      }
      $id = "$month:$off";
      $off += strlen($line);
      $row = json_decode($line, true);
      if (is_array($row)) {
        $items[] = ['id' => $id] + $row;
      } else {
        $skipped++;
      }
      $bytes += strlen($line);
      // Never give out a cursor just after an unterminated historic line.
      if ($bytes >= READ_BYTES && substr($line, -1) === "\n") {
        flock($fh, LOCK_UN);
        fclose($fh);
        return ['items' => $items, 'next' => "$month:$off", 'more' => true, 'skipped' => $skipped];
      }
    }
    if (!feof($fh)) fail('cannot finish reading log');
    flock($fh, LOCK_UN);
    fclose($fh);
    $next = "$month:$off";
  }
  return ['items' => $items, 'next' => $next, 'more' => false, 'skipped' => $skipped];
}

/** Why a Nava event can't be stored, or null when it can. */
function event_problem($e): ?string {
  if (!is_array($e)) {
    return 'not an object';
  }
  if (!is_string($e['id'] ?? null) || !preg_match('/^[A-Za-z0-9_.:-]{1,100}$/', $e['id'])) {
    return 'bad id';
  }
  if (!is_string($e['type'] ?? null) || !preg_match('/^[a-z-]{1,40}$/', $e['type'])) {
    return 'bad type';
  }
  if (!is_int($e['at'] ?? null) || $e['at'] < 0 || $e['at'] > 8640000000000000) {
    return 'bad time';
  }
  return null;
}

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$isHook = isset($_GET['k']);
if ($isHook) {
  // The webhook comes from a browser extension, whose origin isn't Nava's: the token is the guard.
  header('Access-Control-Allow-Origin: *');
} elseif (is_array($ORIGINS) && in_array($origin, $ORIGINS, true)) {
  header("Access-Control-Allow-Origin: $origin");
  header('Vary: Origin');
}
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Nava-Token');
header('Access-Control-Max-Age: 86400');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
  http_response_code(204);
  exit;
}

// Web Scrobbler. It counts only HTTP 200 as delivered and never retries, so real status codes here.
if ($isHook) {
  if ($method !== 'POST') {
    reply(405, ['ok' => false, 'error' => 'POST only']);
  }
  if (!is_string($_GET['k']) || !token_set($TOKEN) || !hash_equals(scrobble_token($TOKEN), (string) $_GET['k'])) {
    reply(403, ['ok' => false, 'error' => 'bad token']);
  }
  $raw = read_body(MAX_WEBHOOK);
  if ($raw === null) {
    reply(413, ['ok' => false, 'error' => 'too large']);
  }
  $body = json_decode($raw, true, 64);
  if (!is_array($body) || !is_string($body['eventName'] ?? null)) {
    reply(400, ['ok' => false, 'error' => 'not a Web Scrobbler event']);
  }
  $line = encode(['v' => 1, 't' => now_ms(), 'b' => $body]);
  $listened = in_array($body['eventName'], ['scrobble', 'loved'], true);
  if (!append($BASE, $listened ? 'ws' : 'np', $line . "\n")) {
    reply(500, ['ok' => false, 'error' => 'could not write']);
  }
  if (!$listened && !write_atomic("$BASE/now.json", $line)) {
    reply(500, ['ok' => false, 'error' => 'could not update now playing']);
  }
  reply(200, ['ok' => true]);
}

$sent = $_SERVER['HTTP_X_NAVA_TOKEN'] ?? '';
$authed = token_set($TOKEN) && is_string($sent) && hash_equals($TOKEN, $sent);

if ($method === 'GET' && !isset($_GET['log']) && !isset($_GET['now'])) {
  // Health: open to anyone who can reach the NAS, so it says nothing about what's stored.
  $health = [
    'ok' => true,
    'service' => 'nava',
    'version' => VERSION,
  ];
  if ($authed) {
    $health += ['authed' => true, 'tokenSet' => true, 'writable' => writable($BASE)];
    if (!$health['writable']) reply(200, $health);
    $last = [];
    foreach (['ws', 'np', 'app'] as $kind) {
      $files = months($BASE, $kind);
      $last[$kind] = $files ? filemtime(end($files)) * 1000 : null;
    }
    $health['last'] = $last;
  }
  reply(200, $health);
}

if (!$authed) {
  fail(token_set($TOKEN) ? 'bad token' : 'receiver has no token yet');
}
if (!writable($BASE)) {
  fail('data folder missing or not writable', ['base' => $BASE]);
}

if ($method === 'GET' && isset($_GET['now'])) {
  if (is_link("$BASE/now.json")) fail('invalid now playing file');
  $now = @file_get_contents("$BASE/now.json");
  reply(200, ['ok' => true, 'now' => $now ? json_decode($now, true) : null]);
}

$log = (string) ($_GET['log'] ?? '');
if (!in_array($log, ['ws', 'app'], true)) {
  fail('unknown log');
}

if ($method === 'GET') {
  $from = (string) ($_GET['from'] ?? '');
  if ($from !== '' && !preg_match('/^\d{4}-\d{2}:\d+$/', $from)) {
    fail('bad cursor');
  }
  reply(200, ['ok' => true] + read_log($BASE, $log, $from));
}

if ($method === 'POST' && $log === 'app') {
  $raw = read_body(MAX_PUSH);
  if ($raw === null) {
    fail('too large');
  }
  $body = json_decode($raw, true, 64);
  if (!is_array($body) || !is_array($body['events'] ?? null)) {
    fail('expected {"events": [...]}');
  }
  $t = now_ms();
  $lines = '';
  $accepted = [];
  $rejected = [];
  foreach ($body['events'] as $e) {
    $problem = event_problem($e);
    $line = $problem === null ? encode(['v' => 1, 't' => $t, 'e' => $e]) : '';
    if ($problem === null && strlen($line) > MAX_EVENT) {
      $problem = 'too large';
    }
    if ($problem !== null) {
      $rejected[] = ['id' => is_array($e) ? ($e['id'] ?? null) : null, 'error' => $problem];
      continue;
    }
    $lines .= $line . "\n";
    $accepted[] = $e['id'];
  }
  if ($lines !== '' && !append($BASE, 'app', $lines)) {
    fail('could not write');
  }
  reply(200, ['ok' => true, 'accepted' => $accepted, 'rejected' => $rejected]);
}

fail('unsupported request');
