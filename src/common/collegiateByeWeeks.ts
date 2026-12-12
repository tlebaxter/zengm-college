// Days the league is playing, or is about to play, where this team has no game.
export const collegiateByeDays = (input: {
	playedDays: readonly number[];
	currentDay: number | undefined;
	userDays: readonly number[];
}): { day: number; played: boolean }[] => {
	const days = new Set(input.playedDays);
	if (input.currentDay !== undefined) {
		days.add(input.currentDay);
	}
	const userDays = new Set(input.userDays);
	return Array.from(days)
		.filter((day) => !userDays.has(day))
		.sort((left, right) => left - right)
		.map((day) => ({
			day,
			played: input.currentDay === undefined || day < input.currentDay,
		}));
};
