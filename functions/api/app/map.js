// GET /api/app/map: курсы и прогресс для мобильного приложения
import { appMap } from "../../_lib/appapi.js";

export const onRequestGet = ({ env, request }) => appMap(env, request);
