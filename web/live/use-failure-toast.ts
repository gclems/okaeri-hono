import { Toast } from "shanty-ui";

/** Tells what went wrong with a command, over whatever is open. */
export function useFailureToast(): (title: string, text: string) => void {
	const { add } = Toast.useToastManager();
	return (title, description) =>
		void add({ title, description, priority: "high", timeout: 8_000 });
}
