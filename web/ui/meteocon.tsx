/**
 * A decorative weather icon. A quarter of the drawing is empty on each side:
 * enlarging it lets what is visible fill the requested size.
 */
export function Meteocon({
	src,
	className,
}: {
	src: string;
	className: string;
}) {
	return (
		<span className={className}>
			<img src={src} alt="" className="size-full scale-200" />
		</span>
	);
}
