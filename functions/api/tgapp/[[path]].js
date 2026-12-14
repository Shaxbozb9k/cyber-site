// /api/tgapp/* — серверная часть мини-приложения владельца. Вся логика в _lib/tgapp.js.
import { handleApp } from "../../_lib/tgapp.js";

export const onRequest = (context) => handleApp(context);
