// GET /api/app/lessons: тексты уроков для мобильного приложения
import { appLessons } from "../../_lib/appapi.js";

export const onRequestGet = ({ env, request }) => appLessons(env, request);
