import { expect, it } from "vitest";
import { createRateHistory } from "../../../server/unifi/rate-history.ts";

const sample = (tick: number, download = 100, upload = 10) => ({
	tick,
	download,
	upload,
});

it("C8: knows nothing before the first sample", () => {
	expect(createRateHistory().summarize(5_000)).toBeNull();
});

it("gives the last rates, their averages, the time covered and the age", () => {
	const history = createRateHistory();
	history.add(sample(1_000, 100, 10));
	history.add(sample(3_000, 300, 0));
	expect(history.summarize(7_500)).toEqual({
		download: 300,
		upload: 0,
		averageDownload: 200,
		averageUpload: 5,
		coveredMs: 2_000,
		ageMs: 4_500,
	});
});

it("keeps the last 100 samples", () => {
	const history = createRateHistory();
	history.add(sample(0, 1_000_000));
	for (let index = 1; index <= 100; index += 1) {
		history.add(sample(index * 2_000));
	}
	expect(history.summarize(200_000)).toMatchObject({
		averageDownload: 100,
		coveredMs: 198_000,
	});
});

it("goes through a short gap, and starts again after a long one", () => {
	const history = createRateHistory();
	history.add(sample(0, 100));
	history.add(sample(30_000, 300));
	expect(history.summarize(30_000)).toMatchObject({
		averageDownload: 200,
		coveredMs: 30_000,
	});
	// Still there for as long as nothing replaces it.
	expect(history.summarize(3_600_000)).toMatchObject({
		download: 300,
		averageDownload: 200,
		ageMs: 3_570_000,
	});
	history.add(sample(3_600_000, 500));
	expect(history.summarize(3_600_000)).toMatchObject({
		averageDownload: 500,
		coveredMs: 0,
		ageMs: 0,
	});
});
