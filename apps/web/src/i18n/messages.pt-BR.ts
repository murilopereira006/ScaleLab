import type { Message } from "./i18n.types";
import type { MessageKey } from "./message-types";

/** Brazilian Portuguese. Must define every key of the English catalog. */
export const ptBR: Readonly<Record<MessageKey, Message>> = {
  "app.name": "ScaleLab",
  "shell.region.palette": "Paleta de componentes",
  "shell.region.canvas": "Canvas da arquitetura",
  "shell.region.inspector": "Inspetor",
  "shell.region.analysis": "Painel de análise",
  "language.label": "Idioma",
  "language.option.en": "English",
  "language.option.pt-BR": "Português (Brasil)",
  "theme.label": "Tema",
  "theme.option.system": "Sistema",
  "theme.option.light": "Claro",
  "theme.option.dark": "Escuro",
};
