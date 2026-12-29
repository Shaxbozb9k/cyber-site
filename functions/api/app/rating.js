// GET и POST /api/app/rating: рейтинг Академии для мобильного приложения
import { ratingGet, ratingPost } from "../../_lib/rating.js";

export const onRequestGet = ({ env, request }) => ratingGet(env, request);
export const onRequestPost = ({ env, request }) => ratingPost(env, request);
