"use server";

import { leaveFlash } from "../flash";
import { formDataToObject } from "./action";
import { go, pageOf, typed } from "./forms";
import {
  classifyReviewErrors,
  createReviewAction,
  deleteReviewAction,
  REVIEW_FIELDS,
} from "./reviews-handlers";

export async function submitReviewForm(
  market: string,
  handle: string,
  data: FormData,
): Promise<void> {
  const path = await pageOf(market, `/products/${encodeURIComponent(handle)}/review`);
  const result = await createReviewAction({ ...formDataToObject(data), market });
  if (!result.ok) {
    const form =
      result.reason === "not-bought" || result.reason === "duplicate" ? result.reason : result.form;
    const errors = classifyReviewErrors(result.errors, data);
    const key = await leaveFlash(path, {
      ...(form === undefined ? {} : { form }),
      errors,
      values: typed(data, REVIEW_FIELDS),
      ...(result.retryAfter === undefined ? {} : { retryAfter: result.retryAfter }),
    });
    return go(`${path}?f=${key}`);
  }
  go(`${path}?sent=1`);
}

export async function deleteReviewForm(
  market: string,
  handle: string,
  data: FormData,
): Promise<void> {
  const path = await pageOf(market, `/products/${encodeURIComponent(handle)}/review`);
  const result = await deleteReviewAction({ ...formDataToObject(data), market, handle });
  if (!result.ok) {
    const key = await leaveFlash(path, {
      ...(result.form === undefined ? {} : { form: result.form }),
      errors: {},
      ...(result.retryAfter === undefined ? {} : { retryAfter: result.retryAfter }),
    });
    return go(`${path}?f=${key}`);
  }
  go(`${path}?deleted=1`);
}
