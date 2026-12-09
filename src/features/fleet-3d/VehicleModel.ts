import * as THREE from 'three';

// Original, generic procedural asset. No claim about exact make or fitted equipment.
// Local forward is +Z. The geometry is shared in instanced fleet rendering.
export function vehicleParts() {
  return [
    {geometry:new THREE.BoxGeometry(2.2,.55,4.8),position:[0,.65,0] as const,color:0x364454,body:false},
    {geometry:new THREE.BoxGeometry(2.15,1.65,1.85),position:[0,1.75,1.35] as const,color:0x3d7297,body:true},
    {geometry:new THREE.BoxGeometry(1.84,.65,.08),position:[0,2.02,2.30] as const,color:0xb8d7e4,body:false},
    {geometry:new THREE.BoxGeometry(2.05,.18,.3),position:[0,.82,2.35] as const,color:0xa1aab2,body:false},
    {geometry:new THREE.CylinderGeometry(.46,.46,.32,12).rotateZ(Math.PI/2),position:[-1.12,.48,1.5] as const,color:0x25303a,body:false},
    {geometry:new THREE.CylinderGeometry(.46,.46,.32,12).rotateZ(Math.PI/2),position:[1.12,.48,1.5] as const,color:0x25303a,body:false},
    {geometry:new THREE.CylinderGeometry(.46,.46,.32,12).rotateZ(Math.PI/2),position:[-1.12,.48,-1.45] as const,color:0x25303a,body:false},
    {geometry:new THREE.CylinderGeometry(.46,.46,.32,12).rotateZ(Math.PI/2),position:[1.12,.48,-1.45] as const,color:0x25303a,body:false},
  ];
}
export function createGenericTractor() {
  const group = new THREE.Group();
  for (const p of vehicleParts()) {
    const mesh=new THREE.Mesh(p.geometry,new THREE.MeshStandardMaterial({color:p.color,roughness:.72}));
    mesh.position.set(p.position[0],p.position[1],p.position[2]);group.add(mesh);
  }
  return group;
}
export function disposeScene(scene: THREE.Object3D) {
  scene.traverse(obj=>{
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mats=Array.isArray(obj.material)?obj.material:[obj.material];
      mats.forEach(m=>m.dispose());
      if(obj instanceof THREE.InstancedMesh) obj.dispose();
    }
  });
}
