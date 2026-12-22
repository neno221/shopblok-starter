import { isolateObjectProperty, type PayloadRequest } from "payload";

/**
 * Runs Local API calls on a copy of the request, so that they change nothing on the one in
 * progress. Payload sets `req.locale`, `req.fallbackLocale` and `req.context` to the call's, so
 * without this the hooks of the save in progress would run in another language after the first call
 * (T65's page hooks; a post's slug check, PR 100 review item 2, whose `locale: "all"` read emptied
 * the save's texts). `run` must pass the request it is given to every call, never the outer one.
 *
 * Those three properties are the copy's own; everything else, `transactionID` included, is read and
 * written on the real request, so the calls stay in the save's transaction.
 *
 * Nothing is saved and put back afterwards: Payload runs a bulk delete's `beforeDelete` hooks, and
 * all fields' validators, at the same time on one request, so two runs would save each other's
 * temporary `"all"` and leave it on the request (bug audit 2026-12-19, M24). What `run` puts in the
 * copy's `context` is lost with it: write anything to keep on the outer request after the call.
 *
 * A call must pass `depth: 0` (PR 197 review, item 5): the data loader that fills in relations is
 * bound to the outer request and would set its locale.
 */
export async function keepingRequest<T>(
  req: PayloadRequest,
  run: (req: PayloadRequest) => Promise<T>,
): Promise<T> {
  return run(isolateObjectProperty(req, ["locale", "fallbackLocale", "context"]));
}
