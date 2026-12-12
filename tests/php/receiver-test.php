<?php
// Runs nas/nava.php under PHP's built-in server and checks it from outside, as the
// NAS would be used: php tests/php/receiver-test.php
declare(strict_types=1);

$root = sys_get_temp_dir() . '/nava-receiver-' . bin2hex(random_bytes(4));
$web = "$root/web";
$data = "$root/data";
mkdir($web, 0777, true);
mkdir($data, 0777, true);
copy(__DIR__ . '/../../nas/nava.php', "$web/nava.php");
$token = 'test-token-abcdefghij';
file_put_contents("$web/nava-config.php", "<?php return ['token' => '$token', 'base' => '$data'];");
$hookKey = substr(hash('sha256', 'nava-scrobble:' . $token), 0, 24);

$socket = stream_socket_server('tcp://127.0.0.1:0');
$port = explode(':', stream_socket_get_name($socket, false))[1];
fclose($socket);
$server = proc_open(
  // Own the process group so shutting down also stops all four PHP workers.
  [PHP_BINARY, '-r', 'if (posix_setsid() < 0) exit(1); pcntl_exec(PHP_BINARY, array_slice($argv, 1));', '--', '-S', "127.0.0.1:$port", '-t', $web],
  [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
  $pipes,
  null,
  ['PHP_CLI_SERVER_WORKERS' => '4'],
);
$pid = proc_get_status($server)['pid'];
register_shutdown_function(static function () use ($server, $pid) {
  posix_kill(-$pid, SIGTERM);
  proc_close($server);
});
$base = "http://127.0.0.1:$port/nava.php";
for ($i = 0; $i < 50 && !@file_get_contents($base); $i++) {
  usleep(100_000);
}

$failures = 0;
function check(bool $ok, string $what): void {
  global $failures;
  echo ($ok ? 'ok   ' : 'FAIL ') . $what . "\n";
  if (!$ok) {
    $failures++;
  }
}

/** @return array{0:int,1:mixed,2:array<string,string>} */
function http(string $method, string $url, ?string $body = null, array $headers = []): array {
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADER => true,
    CURLOPT_HTTPHEADER => $headers,
  ]);
  if ($body !== null) {
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
  }
  $raw = (string) curl_exec($ch);
  $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  $split = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
  $head = [];
  foreach (explode("\r\n", substr($raw, 0, $split)) as $h) {
    if (str_contains($h, ':')) {
      [$k, $v] = explode(':', $h, 2);
      $head[strtolower(trim($k))] = trim($v);
    }
  }
  return [$code, json_decode(substr($raw, $split), true), $head];
}

function song(string $artist, string $track, int $start): array {
  return [
    'parsed' => ['artist' => $artist, 'track' => $track, 'originUrl' => 'https://soundcloud.com/x/y'],
    'processed' => ['artist' => null, 'track' => null],
    'metadata' => ['label' => 'SoundCloud', 'startTimestamp' => $start],
  ];
}

$app = ['X-Nava-Token: ' . $token, 'Origin: https://ethan-ghoreishi.github.io'];
$json = ['Content-Type: application/json'];

// Health: open, says nothing stored.
[$code, $h] = http('GET', $base);
check($code === 200 && $h['ok'] === true && $h['service'] === 'nava', 'health answers');
check(array_keys($h) === ['ok', 'service', 'version'], 'health without token: no stored detail');

// Webhook.
$scrobble = json_encode(['eventName' => 'scrobble', 'time' => 1, 'data' => ['song' => song('Shajarian', 'Bidad', 1765000000), 'songs' => [song('Shajarian', 'Bidad', 1765000000)], 'currentlyPlaying' => false]]);
[$code] = http('POST', "$base?k=wrong", $scrobble, $json);
check($code === 403, 'webhook: wrong key refused with 403');
[$code] = http('POST', "$base?k=$token", $scrobble, $json);
check($code === 403, 'webhook: app token is not the scrobble key');
[$code, , $head] = http('POST', "$base?k=$hookKey", $scrobble, array_merge($json, ['Origin: safari-web-extension://abc']));
check($code === 200 && ($head['access-control-allow-origin'] ?? '') === '*', 'webhook: scrobble stored, 200, any origin');
[$code] = http('POST', "$base?k=$hookKey", '{"no":"event"}', $json);
check($code === 400, 'webhook: non-event body refused');
[$code] = http('POST', "$base?k=$hookKey", str_repeat('x', 262145), $json);
check($code === 413, 'webhook: oversized body refused');
[$code] = http('POST', "$base?k=$hookKey", json_encode(['eventName' => 'nowplaying', 'time' => 2, 'data' => ['song' => song('Lotfi', 'Dashti', 1765000300)]]), $json);
check($code === 200, 'webhook: now playing stored');
[$code] = http('OPTIONS', "$base?k=$hookKey");
check($code === 204, 'webhook: preflight 204');

// App reads.
[$code, $r] = http('GET', "$base?log=ws", null, ['X-Nava-Token: nope']);
check($code === 200 && $r['ok'] === false && $r['error'] === 'bad token', 'app: bad token is ok:false with 200');
[$code, $r, $head] = http('GET', "$base?log=ws", null, $app);
check(count($r['items']) === 1 && $r['items'][0]['b']['eventName'] === 'scrobble', 'app: ws log has the scrobble only (now playing kept apart)');
check(($head['access-control-allow-origin'] ?? '') === 'https://ethan-ghoreishi.github.io', 'app: CORS for the Pages origin');
[, , $head] = http('GET', "$base?log=ws", null, ['X-Nava-Token: ' . $token, 'Origin: https://evil.example']);
check(!isset($head['access-control-allow-origin']), 'app: no CORS for other origins');
$cursor = $r['next'];
check(preg_match('/^\d{4}-\d{2}:\d+$/', $cursor) === 1 && $r['more'] === false, 'app: cursor returned');
[, $r] = http('GET', "$base?now=1", null, $app);
check(($r['now']['b']['eventName'] ?? '') === 'nowplaying', 'app: now playing readable');
[, $r] = http('GET', $base, null, $app);
check(($r['authed'] ?? false) === true && $r['writable'] && is_int($r['last']['ws']), 'health with token: last receive times');

// Pushing events: accepted, rejected per event, idempotent ids left to the client.
$events = [
  ['id' => 'e1', 'v' => 1, 'type' => 'moment', 'at' => 1765000000000, 'felt' => ['حال']],
  ['id' => 'bad id!', 'v' => 1, 'type' => 'moment', 'at' => 1],
  ['id' => 'e2', 'v' => 1, 'type' => 'love', 'at' => 1765000000001],
  ['id' => 'e3', 'v' => 1, 'type' => 'note', 'at' => 1, 'note' => str_repeat('x', 40000)],
];
[, $r] = http('POST', "$base?log=app", json_encode(['events' => $events]), array_merge($app, $json));
check($r['ok'] === true && $r['accepted'] === ['e1', 'e2'], 'push: valid events accepted');
check(count($r['rejected']) === 2 && $r['rejected'][1]['error'] === 'too large', 'push: invalid and oversized events rejected by id');
[, $r] = http('GET', "$base?log=app", null, $app);
check(array_map(fn($i) => $i['e']['id'], $r['items']) === ['e1', 'e2'], 'read app log');
check($r['items'][0]['e']['felt'] === ['حال'], 'Persian text survives');
$appCursor = $r['next'];
[, $r] = http('GET', "$base?log=app&from=" . urlencode($appCursor), null, $app);
check($r['items'] === [] && $r['next'] === $appCursor, 'read from cursor: nothing new');
[, $r] = http('GET', "$base?log=app&from=../etc", null, $app);
check($r['ok'] === false, 'bad cursor refused');

// Concurrent webhooks: every line complete, none lost.
$mh = curl_multi_init();
$handles = [];
for ($i = 0; $i < 40; $i++) {
  $ch = curl_init("$base?k=$hookKey");
  $body = json_encode(['eventName' => 'loved', 'time' => $i, 'data' => ['song' => song("Artist $i", str_repeat('long title ', 50), 1765001000 + $i), 'isLoved' => true]]);
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $json]);
  curl_multi_add_handle($mh, $ch);
  $handles[] = $ch;
}
do {
  curl_multi_exec($mh, $running);
  curl_multi_select($mh);
} while ($running > 0);
$codes = array_map(fn($ch) => curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $handles);
check(count(array_filter($codes, fn($c) => $c === 200)) === 40, 'concurrent: all 40 webhooks answered 200');
[, $r] = http('GET', "$base?log=ws&from=" . urlencode($cursor), null, $app);
check(count($r['items']) === 40 && $r['skipped'] === 0, 'concurrent: 40 complete lines after the cursor');

// A torn last line (crash mid-write): readers stop before it, the next append closes it off.
$file = glob("$data/ws-*.jsonl")[0];
[, $r] = http('GET', "$base?log=ws", null, $app);
$end = $r['next'];
file_put_contents($file, '{"v":1,"t":5,"b":{"eventName":"scr', FILE_APPEND);
[, $r] = http('GET', "$base?log=ws&from=" . urlencode($end), null, $app);
check($r['items'] === [] && $r['next'] === $end && $r['torn'], 'torn line: reader waits before it');
http('POST', "$base?k=$hookKey", $scrobble, $json);
[, $r] = http('GET', "$base?log=ws&from=" . urlencode($end), null, $app);
check(count($r['items']) === 1 && $r['skipped'] === 1, 'torn line: skipped once closed off, next line intact');

// An older month with a torn end doesn't stall the reader.
file_put_contents("$data/ws-2020-01.jsonl", '{"v":1,"t":1,"b":{"eventName":"scrobble"}}' . "\n" . '{"broken');
[, $r] = http('GET', "$base?log=ws", null, $app);
check($r['items'][0]['id'] === '2020-01:0' && $r['skipped'] >= 2, 'old month with a torn end: read past it');
file_put_contents("$data/ws-2020-01.jsonl", str_repeat('x', 2097152));
[, $r] = http('GET', "$base?log=ws", null, $app);
check($r['more'] && $r['skipped'] === 1 && count($r['items']) === 1, 'page break passes an unterminated historical line');
[, $r] = http('GET', "$base?log=ws&from=" . urlencode($r['next']), null, $app);
check($r['ok'] && count($r['items']) > 0, 'next page can resume after a damaged month');

[, $r] = http('GET', "$base?log=app&from=2020-02:1", null, $app);
check(!$r['ok'], 'missing cursor month stops sync');
[, $r] = http('GET', "$base?log=app&from=" . gmdate('Y-m') . ':999999', null, $app);
check(!$r['ok'], 'truncated log stops sync');
file_put_contents("$root/sentinel", 'untouched');
symlink("$root/sentinel", "$data/ws-2021-02.jsonl");
[, $r] = http('GET', "$base?log=ws", null, $app);
check(!$r['ok'], 'never follow linked logs');
rename($file, $file . '.saved');
symlink("$root/sentinel", $file);
[$code] = http('POST', "$base?k=$hookKey", $scrobble, $json);
check($code === 500 && file_get_contents("$root/sentinel") === 'untouched', 'refuse a linked append destination');

// No data folder: refuse, never write anywhere else.
file_put_contents("$web/nava-config.php", "<?php return ['token' => '$token', 'base' => '$root/missing'];");
[$code] = http('POST', "$base?k=$hookKey", $scrobble, $json);
check($code === 500, 'no data folder: webhook refused');
[, $r] = http('GET', $base, null, $app);
check($r['writable'] === false, 'no data folder: health says not writable');
check(!is_dir("$root/missing") && count(glob("$web/*")) === 2, 'no data folder: nothing written into the web folder');

exec('rm -rf ' . escapeshellarg($root));
echo $failures === 0 ? "\nAll receiver checks passed.\n" : "\n$failures receiver check(s) failed.\n";
exit($failures === 0 ? 0 : 1);
