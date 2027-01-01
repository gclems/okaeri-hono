import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SlidingViews } from "./sliding-views.tsx";

it("shows one view, and puts the others aside, out of reach", () => {
	const views = ["a", "b", "c"].map((id) => ({ id, content: `View ${id}` }));
	const html = renderToStaticMarkup(
		createElement(SlidingViews, { views, current: "b" }),
	);
	const tagOf = (id: string) =>
		html.match(new RegExp(`<div ([^>]*)>View ${id}`))?.[1] ?? "";
	expect(tagOf("a")).toMatch(/inert.*\s-translate-x-full/);
	expect(tagOf("b")).not.toMatch(/inert|translate|opacity/);
	expect(tagOf("c")).toMatch(/inert.*\stranslate-x-full/);
});
