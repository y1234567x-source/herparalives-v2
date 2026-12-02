import { z } from "zod";

const nickname = z.string().transform((value) => value.trim()).refine((value) =>
  Array.from(value).length <= 24 && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value),
  "昵称须为 1–24 个字符，且不能包含控制字符。",
);

export const profileUpdateSchema = z.strictObject({
  nickname: nickname.nullable().transform((value) => value || null),
});

export const profileSchema = z.object({ nickname: z.string().nullable() });
export type Profile = z.infer<typeof profileSchema>;
