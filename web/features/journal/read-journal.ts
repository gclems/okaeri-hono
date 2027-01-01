import { api, type JournalEvent, journalPage } from "#shared/api.ts";

const TIMEOUT_MS = 10_000;

/** The latest events, from the newest. Rejects when they cannot be read. */
export async function readJournal(
	limit: number,
	request: typeof fetch = fetch,
): Promise<JournalEvent[]> {
	const { method, path } = api.journal;
	const response = await request(`${path}?limit=${limit}`, {
		method,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`The journal answered ${response.status}`);
	return journalPage.parse(await response.json()).events;
}
