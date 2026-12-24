import i18next from "i18next";
import EnglishUS from "./language/en.json" with { type: "json" };
import French from "./language/fr.json" with { type: "json" };

export const resources = {
	en: { translation: EnglishUS },
	fr: { translation: French },
};

i18next.init({
	lng: "en",
	fallbackLng: "en",
	resources,
	returnNull: false,
});

export default i18next;
