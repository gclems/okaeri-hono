import { z } from "zod";
import { weatherCondition } from "#shared/devices.ts";
import type { Forecast, ForecastKind } from "../home/home-state.ts";
import type { Log } from "../lib/log.ts";
import type { Link } from "./commands.ts";
import { answerWithin } from "./connection.ts";
import { parseList } from "./messages.ts";
import type { Timings } from "./timings.ts";

const optionalNumber = z
	.number()
	.nullish()
	.transform((value) => value ?? null);

const forecast = z
	.object({
		// Without an offset, the same text would be another hour elsewhere.
		datetime: z.iso.datetime({ offset: true }),
		condition: z.unknown().optional(),
		temperature: optionalNumber,
		templow: optionalNumber,
		humidity: optionalNumber,
	})
	.transform(
		(item): Forecast => ({
			at: new Date(item.datetime),
			condition: weatherCondition.safeParse(item.condition).data ?? null,
			temperature: item.temperature,
			lowTemperature: item.templow,
			humidity:
				item.humidity !== null && item.humidity >= 0 && item.humidity <= 100
					? item.humidity
					: null,
		}),
	);

/** Forecasts by entity. */
const answer = z.object({
	response: z.record(z.string(), z.object({ forecast: z.unknown() })),
});

export type ForecastReader = ReturnType<typeof createForecastReader>;

/**
 * Reads forecasts, which are not states. Home Assistant gives them through a
 * service, but one that changes nothing: this is not a command, and no route
 * leads here. Nothing waits for a connection (F10).
 */
export function createForecastReader({
	log,
	timings,
}: {
	log: Log;
	timings: Timings;
}) {
	let link: Link | null = null;
	return {
		/** Reads go through this connection, until it ends. */
		open(opened: Link): void {
			link = opened;
			opened.signal.addEventListener("abort", () => {
				if (link === opened) link = null;
			});
		},
		async read(entityId: string, kind: ForecastKind): Promise<Forecast[]> {
			if (!link?.connection.connected) {
				throw new Error("Home Assistant is disconnected");
			}
			const { connection, signal } = link;
			const result = await answerWithin(
				connection.sendMessagePromise({
					type: "call_service",
					domain: "weather",
					service: "get_forecasts",
					service_data: { type: kind },
					target: { entity_id: entityId },
					return_response: true,
				}),
				timings.answerTimeoutMs,
				signal,
			);
			const { items, rejected } = parseList(
				forecast,
				answer.safeParse(result).data?.response[entityId]?.forecast,
			);
			if (rejected.length > 0 && items.length === 0) {
				// Asked again soon, while the previous forecasts remain.
				throw new Error(`Every forecast is malformed: ${rejected[0]}`);
			}
			if (rejected.length > 0) {
				log.error("Malformed forecasts ignored", rejected[0], {
					kind,
					ignored: rejected.length,
				});
			}
			return items;
		},
	};
}
