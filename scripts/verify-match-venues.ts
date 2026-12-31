import assert from 'node:assert/strict';
import { publicMatchVenue, publicMatchSummary, VENUE_TBC, VENUE_UNVERIFIED } from '../cf-lib/matchVenues';
import { resolveAuthoritativeEplVenue } from '../cf-lib/sportsdb';
const match = (id:string,date:string,home:string,away:string,venue:string,status='UPCOMING')=>({
  id, competition:'ETHIOPIAN_PREMIER_LEAGUE',date,homeTeam:{id:home},awayTeam:{id:away},venue,status
});
const rd4=match('m-epl-rd4','2026-10-26','wolaitta','halaba','Adama Science and Technology University Stadium','FINISHED');
assert.equal(publicMatchVenue(rd4), VENUE_UNVERIFIED);
assert.equal(publicMatchSummary({...rd4, summary:'Round 4 away trip against Wolaitta Dicha at Adama Science and Technology Stadium.'}), 'Round 4 away trip against Wolaitta Dicha.');
const rd7=match('m-epl-rd7','2026-11-27','bunna','halaba','Addis Ababa Stadium','FINISHED');
assert.equal(publicMatchVenue(rd7),'Addis Ababa Stadium');
assert.match(publicMatchSummary({...rd7,summary:'Round 7: Halaba Ketema travel to Hawassa University Stadium to face Ethiopian Coffee SC (Bunna).'}), /Addis Ababa Stadium/);
assert.equal(publicMatchSummary({...rd7,summary:'Admin authored summary'}),'Admin authored summary');
assert.equal(publicMatchVenue(match('m-epl-rd12','2027-01-01','halaba','hawassa','Halaba Stadium, Halaba Kulito')),'Halaba Stadium, Halaba Kulito');
const rd15=match('m-epl-rd15','2027-01-23','shaggar','halaba','Hawassa University Stadium');
assert.equal(publicMatchVenue(rd15),VENUE_TBC);
assert.equal(publicMatchVenue({...rd15,venue:'Official stadium entered by admin'}),'Official stadium entered by admin');
assert.equal(publicMatchVenue({...rd15,date:'2027-01-24'}),'Hawassa University Stadium');
assert.equal(publicMatchVenue({...rd15,homeTeam:{id:'adama'}}),'Hawassa University Stadium');
assert.equal(resolveAuthoritativeEplVenue('halaba','Hawassa University Stadium','Halaba Stadium, Halaba Kulito'),'Halaba Stadium, Halaba Kulito');
assert.equal(resolveAuthoritativeEplVenue('bunna','Addis Ababa Stadium','Other confirmed ground'),'Other confirmed ground');
assert.equal(resolveAuthoritativeEplVenue('halaba',undefined,undefined),VENUE_TBC);
assert.equal(resolveAuthoritativeEplVenue('shaggar',undefined,undefined),VENUE_TBC);
console.log('Match-specific venue confidence and stored override checks passed.');
