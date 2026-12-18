/** Reserve space once and keep the original count when an array is appended to itself. */
export function appendAll<T>(target: T[], source: T[]): void {
	const count = source.length;
	// Small batches benefit from the array's existing spare capacity.
	if (count < 32) {
		for (let i = 0; i < count; i++) target.push(source[i]);
		return;
	}
	const start = target.length;
	target.length += count;
	for (let i = 0; i < count; i++) target[start + i] = source[i];
}
