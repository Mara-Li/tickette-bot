import { loadEnvFile } from "node:process";
export function resolveEnv() {
	if (process.env.ENV === "production") loadEnvFile(".env.prod");
	else loadEnvFile(".env");
}