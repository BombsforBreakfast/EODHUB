import { normalizeJobPhrase } from "./jobReviewPreferences";

// Only specific mission language may override a title exclusion. Employer
// names, search channels and a bare EOD in a description are insufficient.
const direct = /\b(?:explosives? ordnance(?: disposal)?|uxo|unexploded ordnance|bomb (?:squad|techs?|technicians?|disposal)|hazardous devices? (?:school|techs?|technicians?)|navscoleod|nseod|c ied|counter ied|iedd|mine action|demining|deminers?|eore|munitions response|explosives? safety|ordnance safety|cwmd|c wmd|counter(?:ing)? weapons of mass destruction)\b/;
const duty = /\b(?:eod (?:team|program|qualified|qualification|experience|training|school|background|support|operations|technicians?|techs?|instructors?|specialists?|unit|certification)|(?:experience in|qualified in|supporting|supports?|military|prior|former|certified|trained in|assists?) (?:the |an )?eod)\b/;
const adjacent = /\b(?:cbrne?|wmd|uas|uav|drones?|c uas|counter uas|munitions|ordnance|ammunition|explosives?|hazmat|energetics|geophysical classification|electronic[s]? exploitation|improvised explosive devices?)\b/;

export function jobFit(title: string, description = "") {
  const role = normalizeJobPhrase(title);
  const body = description.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|amp|#160);/gi, " ");
  const evidence = body.replace(/eod\s*\(i\.e\.,?\s*start date\)/gi, "start date").split(/[.;\n]/).map(normalizeJobPhrase)
    .map(s => s.replace(/\bcenter for women s mood disorders cwmd\b/g, "mood disorders")).filter(s =>
    !/\b(?:services (?:include|to department)|our clients include|our customers include|founded by|about our company|equal opportunity employer|entry on duty|end of day|eod i e start date|by eod|before eod|at eod|eod date)\b/.test(s));
  if (direct.test(role.replace(/center for women s mood disorders cwmd/g, "mood disorders")) || /\beod\b/.test(role) || evidence.some(s => direct.test(s) || duty.test(s))) return "high";
  if (adjacent.test(role) || evidence.some(s => adjacent.test(s) || /\beod\b/.test(s))) return "possible";
  return "low";
}
