// GET и POST /api/app/friends: друзья и вызовы для мобильного приложения
import { friendsGet, friendsPost } from "../../_lib/friends.js";

export const onRequestGet = ({ env, request }) => friendsGet(env, request);
export const onRequestPost = ({ env, request }) => friendsPost(env, request);
