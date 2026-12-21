import type { resources } from "../locales/init";

declare module "i18next" {
	interface CustomTypeOptions {
		readonly resources: (typeof resources)["en"];
		readonly returnNull: false;
	}
}
