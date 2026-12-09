export interface FleetModelDefinition {
  id:string;
  label:string;
  assetPath:string;
  category:'generic-tractor'|'verified-vehicle';
  source:string;
  dimensionsMeters:readonly [number,number,number];
  forwardAxis:'+Z';
}
export const FLEET_MODELS:Readonly<Record<string,FleetModelDefinition>>=Object.freeze({
  'generic-terminal-tractor':Object.freeze({id:'generic-terminal-tractor',label:'مدل عمومی کشنده',assetPath:'models/fleet/generic-terminal-tractor.glb',category:'generic-tractor',source:'Original generated project asset',dimensionsMeters:[2.76,2.63,5.5] as const,forwardAxis:'+Z'})
});
// Only manually verified exact model names may be registered here. No fuzzy or vendor inference.
const verifiedMappings:Readonly<Record<string,string>>=Object.freeze({});
export function resolveFleetModel(reportedModel:string|null|undefined):FleetModelDefinition {
  const key=reportedModel?.trim().toLowerCase()??'';
  const id=Object.hasOwn(verifiedMappings,key)?verifiedMappings[key]:'generic-terminal-tractor';
  return Object.hasOwn(FLEET_MODELS,id)?FLEET_MODELS[id]:FLEET_MODELS['generic-terminal-tractor'];
}
