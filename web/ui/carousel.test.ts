import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Carousel } from "./carousel.tsx";

const render = (ids: string[]) =>
	renderToStaticMarkup(
		createElement(Carousel, {
			label: "Pièces",
			slides: ids.map((id) => ({ id, name: id, content: `Slide ${id}` })),
			index: 0,
			onIndexChange: () => {},
		}),
	);

it("loops with copies that can be neither read nor reached", () => {
	const items = render(["a", "b", "c"]).match(/<li.*?<\/li>/g) ?? [];
	expect(items.map((item) => item.match(/Slide (.)/)?.[1])).toEqual([
		..."cabca",
	]);
	expect(items.map((item) => /inert.*aria-hidden="true"/.test(item))).toEqual([
		true,
		false,
		false,
		false,
		true,
	]);
});

it("has neither copy nor button for a single slide", () => {
	const html = render(["a"]);
	expect(html.match(/Slide a/g)).toHaveLength(1);
	expect(html).not.toContain("button");
});
