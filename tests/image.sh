#!/bin/sh
# Runs a built image the way the Raspberry Pi does, then checks what it serves.
set -eu

image="$1"
# Nothing answers on these addresses: the server must be healthy all the same.
container=$(docker run --detach --init \
	--env HOME_ASSISTANT_URL=127.0.0.1:1 \
	--env HOME_ASSISTANT_SCHEME=ws \
	--env HOME_ASSISTANT_TOKEN=dummy \
	--env MET_NO_URL=http://127.0.0.1:1 \
	"$image")
trap 'docker rm --force --volumes "$container" >/dev/null' EXIT

status=starting
for _ in $(seq 40); do
	status=$(docker inspect --format '{{.State.Health.Status}}' "$container")
	[ "$status" = starting ] || break
	sleep 1
done
if [ "$status" != healthy ]; then
	docker logs "$container"
	echo "Container is $status" >&2
	exit 1
fi

docker exec "$container" node --input-type=module --eval '
	const get = (path) => fetch(`http://127.0.0.1:3000${path}`);
	const page = await (await get("/")).text();
	const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
	if (!script || !(await get(script)).ok) throw new Error("Front end is missing");
	const health = await (await get("/healthz")).json();
	const build = page.match(/name="okaeri-build" content="([^"]*)"/)?.[1];
	// Otherwise, every screen would reload for nothing.
	if (build !== health.version) throw new Error(`Page is ${build}, server is ${health.version}`);
	if (process.getuid() === 0) throw new Error("Container runs as root");
	console.log(process.arch, process.version, health);
'

docker stop "$container" >/dev/null
code=$(docker inspect --format '{{.State.ExitCode}}' "$container")
docker logs "$container"
[ "$code" = 0 ] || { echo "Stopped with code $code" >&2; exit 1; }
