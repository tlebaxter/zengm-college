import type { SeatProduct, StadiumZone } from "./types.ts";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export const revenueMaxPrice = (
	seats: number,
	demandAt: (price: number) => number,
) => {
	if (seats <= 0) {
		return 0;
	}
	let bestPrice = 1;
	let bestRevenue = -1;
	for (let price = 1; price <= 250; price += 1) {
		const sold = Math.min(seats, Math.max(0, demandAt(price)));
		const revenue = sold * price;
		if (revenue > bestRevenue) {
			bestRevenue = revenue;
			bestPrice = price;
		}
	}
	return bestPrice;
};

export const chairDemand = (baseAttendance: number, price: number) => {
	if (price <= 0) {
		return 0;
	}
	return (baseAttendance * 0.0575 * 2250) / price ** 2;
};

export const leaseRate = (input: {
	hype: number;
	winPct: number;
	alumniWealth: number;
	age: number;
	price: number;
	product: SeatProduct;
}) => {
	const hype = bound(input.hype, 0, 1);
	const wins = bound(input.winPct, 0, 1);
	const wealth = bound(input.alumniWealth, 0, 100) / 100;
	const agePenalty = bound(input.age, 0, 40) / 80;
	const quote =
		input.product === "box" || input.product === "onFieldSuite" ? 180 : 90;
	const asked = input.price <= 0 ? quote : input.price;
	const stretch = bound(asked / quote, 0.4, 2.5);
	const appetite = 0.35 + 0.2 * hype + 0.25 * wins + 0.25 * wealth - agePenalty;
	return bound(appetite / stretch, 0.05, 0.98);
};

export const zoneLeasePrice = (zone: StadiumZone) => {
	if (zone.kind === "partyDeck") {
		return zone.price > 0 ? zone.price : 140;
	}
	if (
		zone.product === "club" ||
		zone.product === "box" ||
		zone.product === "onFieldSuite"
	) {
		return zone.price;
	}
	return 0;
};

export const concessionPerPerson = (
	product: SeatProduct | "none",
	tier: "low" | "standard" | "high",
) => {
	const base =
		product === "bench"
			? 8
			: product === "chair"
				? 15
				: product === "club"
					? 35
					: product === "box" || product === "onFieldSuite"
						? 80
						: 12;
	if (tier === "low") {
		return base * 0.7;
	}
	if (tier === "high") {
		return base * 1.4;
	}
	return base;
};

export const concessionDemandFactor = (tier: "low" | "standard" | "high") => {
	if (tier === "low") {
		return 1.02;
	}
	if (tier === "high") {
		return 0.97;
	}
	return 1;
};
