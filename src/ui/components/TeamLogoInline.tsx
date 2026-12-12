import type { CSSProperties } from "react";

export const TeamLogoInline = ({
	alt = "",
	className,
	imgURL,
	imgURLSmall,
	includePlaceholderIfNoLogo,
	onLoad,
	size = 24,
	style,
}: {
	// Defaults to empty, for the common case where the team name is displayed next to the logo
	alt?: string;
	className?: string;
	imgURL?: string;
	imgURLSmall?: string;
	includePlaceholderIfNoLogo?: boolean;
	onLoad?: (image: HTMLImageElement) => void;
	size?: number;
	style?: CSSProperties;
}) => {
	const actualImgURL = imgURLSmall ?? imgURL;
	if (!actualImgURL && !includePlaceholderIfNoLogo) {
		return null;
	}

	return (
		<div
			className={`d-flex align-items-center justify-content-center${
				className ? ` ${className}` : ""
			}`}
			style={{ height: size, width: size, ...style }}
		>
			{actualImgURL ? (
				<img
					className="mw-100 mh-100"
					src={actualImgURL}
					alt={alt}
					ref={
						onLoad
							? (node) => {
									if (node?.complete && node.naturalWidth > 0) {
										onLoad(node);
									}
								}
							: undefined
					}
					onLoad={
						onLoad
							? (event) => {
									onLoad(event.currentTarget);
								}
							: undefined
					}
				/>
			) : null}
		</div>
	);
};
