import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DragControls } from 'three/addons/controls/DragControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// --- Scene Setup ---
let scene: THREE.Scene;

// --- 3D View (Left Panel) ---
let camera: THREE.PerspectiveCamera;
let renderer: THREE.WebGLRenderer;
let labelRenderer: CSS2DRenderer;
let controls: OrbitControls;
let view3D: HTMLElement;

// --- Orthographic Projection View (Right Panel) ---
let orthoScene: THREE.Scene;
let orthoCamera: THREE.OrthographicCamera;
let orthoRenderer: THREE.WebGLRenderer;
let orthoLabelRenderer: CSS2DRenderer;
let viewOrtho: HTMLElement;

// --- Interaction ---
const draggableObjects: THREE.Mesh[] = [];
const orthoDraggableObjects: THREE.Mesh[] = [];
let dragControls: DragControls;
let orthoDragControls: DragControls;

// --- Data Management ---
interface ProjectedPoint {
    name: string;
    point3D: THREE.Mesh;
    frontView: { point: THREE.Mesh; label: CSS2DObject; };
    topView: { point: THREE.Mesh; label: CSS2DObject; };
    projector: THREE.Line;
}
const projectedPoints: ProjectedPoint[] = [];
let pointNameIndex = 0;
const POINT_NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function init() {
    // --- Main 3D Scene ---
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222222);

    // --- Visual Guides ---
    createAxisHelpers();
    createReferencePlanes();

    // --- Lights ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.8);
    directionalLight.position.set(5, 10, 7.5);
    scene.add(directionalLight);

    // --- 3D View (Left) ---
    view3D = document.getElementById('view-3d')!;
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(view3D.clientWidth, view3D.clientHeight);
    view3D.appendChild(renderer.domElement);

    labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(view3D.clientWidth, view3D.clientHeight);
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.top = '0px';
    labelRenderer.domElement.style.pointerEvents = 'none';
    view3D.appendChild(labelRenderer.domElement);
    
    camera = new THREE.PerspectiveCamera(75, view3D.clientWidth / view3D.clientHeight, 0.1, 1000);
    camera.position.set(5, 5, 5);
    camera.lookAt(scene.position);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    // --- Orthographic View (Right) ---
    viewOrtho = document.getElementById('view-ortho')!;
    orthoRenderer = new THREE.WebGLRenderer({ antialias: true });
    orthoRenderer.setPixelRatio(window.devicePixelRatio);
    orthoRenderer.setSize(viewOrtho.clientWidth, viewOrtho.clientHeight);
    viewOrtho.appendChild(orthoRenderer.domElement);

    orthoLabelRenderer = new CSS2DRenderer();
    orthoLabelRenderer.setSize(viewOrtho.clientWidth, viewOrtho.clientHeight);
    orthoLabelRenderer.domElement.style.position = 'absolute';
    orthoLabelRenderer.domElement.style.top = '0px';
    orthoLabelRenderer.domElement.style.pointerEvents = 'none';
    viewOrtho.appendChild(orthoLabelRenderer.domElement);

    orthoScene = new THREE.Scene();
    orthoScene.background = new THREE.Color(0x222222); // Dark mode background
    
    const aspectOrtho = viewOrtho.clientWidth / viewOrtho.clientHeight;
    const frustumSize = 10;
    orthoCamera = new THREE.OrthographicCamera(frustumSize * aspectOrtho / -2, frustumSize * aspectOrtho / 2, frustumSize / 2, frustumSize / -2, 0.1, 1000);
    orthoCamera.position.set(0, 0, 10);
    orthoCamera.lookAt(orthoScene.position);
    createOrthoViewGuides(frustumSize * aspectOrtho / 2);

    // --- Interaction Setup ---
    document.getElementById('place-point-btn')!.addEventListener('click', placePointFromInput);
    document.getElementById('reset-view-btn')!.addEventListener('click', resetCameraView);
    document.getElementById('reset-all-btn')!.addEventListener('click', resetAllPoints);

    setupDragControls();
    setupOrthoDragControls();
    
    window.addEventListener('resize', onWindowResize);
}

function createAxisHelpers() {
    const axes = [
        { dir: new THREE.Vector3(1, 0, 0), color: 0xff0000, label: '+X' },
        { dir: new THREE.Vector3(0, 1, 0), color: 0x00ff00, label: '+Y' },
        { dir: new THREE.Vector3(0, 0, 1), color: 0x00aaff, label: '+Z' },
    ];
    const origin = new THREE.Vector3(0, 0, 0);
    const length = 2.5;

    axes.forEach(axis => {
        scene.add(new THREE.ArrowHelper(axis.dir, origin, length, axis.color));

        const labelDiv = document.createElement('div');
        labelDiv.className = 'axis-label';
        labelDiv.textContent = axis.label;
        const label = new CSS2DObject(labelDiv);
        label.position.copy(axis.dir).multiplyScalar(length + 0.3);
        scene.add(label);
    });
}

function createReferencePlanes() {
    const size = 10;
    const divisions = 10;
    const hpGrid = new THREE.GridHelper(size, divisions, 0x888888, 0x444444);
    scene.add(hpGrid); // HP on XZ plane
    const vpGrid = new THREE.GridHelper(size, divisions, 0x4444ff, 0x222288);
    vpGrid.rotation.x = Math.PI / 2;
    scene.add(vpGrid); // VP on XY plane
}

function createOrthoViewGuides(width: number) {
    const material = new THREE.LineBasicMaterial({ color: 0xaaaaaa });
    const points = [new THREE.Vector3(-width, 0, 0), new THREE.Vector3(width, 0, 0)];
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const xyLine = new THREE.Line(geometry, material);
    orthoScene.add(xyLine);

    // Add VP/HP labels
    const vpLabelDiv = document.createElement('div');
    vpLabelDiv.className = 'projection-label';
    vpLabelDiv.textContent = 'VP';
    const vpLabel = new CSS2DObject(vpLabelDiv);
    vpLabel.position.set(width * 0.9, 0.3, 0);
    orthoScene.add(vpLabel);

    const hpLabelDiv = document.createElement('div');
    hpLabelDiv.className = 'projection-label';
    hpLabelDiv.textContent = 'HP';
    const hpLabel = new CSS2DObject(hpLabelDiv);
    hpLabel.position.set(width * 0.9, -0.4, 0);
    orthoScene.add(hpLabel);
}

function setupDragControls() {
    if (dragControls) dragControls.dispose();
    dragControls = new DragControls([...draggableObjects], camera, renderer.domElement);

    dragControls.addEventListener('dragstart', (event) => {
        controls.enabled = false;
        (event.object.material as THREE.MeshStandardMaterial).emissive.set(0xaa8800);
    });

    dragControls.addEventListener('drag', (event) => {
        const pointData = projectedPoints.find(p => p.point3D === event.object);
        if (pointData) updateProjections(pointData);
    });

    dragControls.addEventListener('dragend', (event) => {
        controls.enabled = true;
        (event.object.material as THREE.MeshStandardMaterial).emissive.set(0x000000);
    });
}

function setupOrthoDragControls() {
    if (orthoDragControls) orthoDragControls.dispose();
    orthoDragControls = new DragControls([...orthoDraggableObjects], orthoCamera, orthoRenderer.domElement);

    orthoDragControls.addEventListener('dragstart', (event) => {
        controls.enabled = false;
        (event.object.material as THREE.MeshBasicMaterial).color.set(0xffa500); // Highlight orange
    });

    orthoDragControls.addEventListener('drag', (event) => {
        const point2D = event.object;
        const pointData = projectedPoints.find(p => p.frontView.point === point2D || p.topView.point === point2D);

        if (pointData) {
            const pos3d = pointData.point3D.position;
            // Prevent dragging a projection across the XY line
            if (pointData.frontView.point === point2D && point2D.position.y < 0) {
                 point2D.position.y = 0;
            } else if (pointData.topView.point === point2D && point2D.position.y > 0) {
                 point2D.position.y = 0;
            }

            if (pointData.frontView.point === point2D) {
                // Dragging front view point (p') -> affects x, y
                pos3d.x = point2D.position.x;
                pos3d.y = point2D.position.y;
            } else { // Dragging top view point (p) -> affects x, z
                pos3d.x = point2D.position.x;
                pos3d.z = -point2D.position.y; // y in ortho is -z in 3D
            }
            updateProjections(pointData);
        }
    });

    orthoDragControls.addEventListener('dragend', (event) => {
        controls.enabled = true;
        (event.object.material as THREE.MeshBasicMaterial).color.set(0xffffff); // Back to white
    });
}

function placePointFromInput() {
    const x = parseFloat((document.getElementById('x-coord') as HTMLInputElement).value);
    const y = parseFloat((document.getElementById('y-coord') as HTMLInputElement).value);
    const z = parseFloat((document.getElementById('z-coord') as HTMLInputElement).value);

    if (isNaN(x) || isNaN(y) || isNaN(z)) {
        alert("Please enter valid numbers for coordinates.");
        return;
    }
    addPointAndProjections(new THREE.Vector3(x, y, z));
}

function addPointAndProjections(position: THREE.Vector3) {
    if (pointNameIndex >= POINT_NAMES.length) {
        alert("Maximum number of points reached.");
        return;
    }
    const name = POINT_NAMES[pointNameIndex++];

    // 1. Create 3D point
    const pointGeometry = new THREE.SphereGeometry(0.1, 32, 16);
    const pointMaterial = new THREE.MeshStandardMaterial({ color: 0xff0000, metalness: 0.1, roughness: 0.5 });
    const point3D = new THREE.Mesh(pointGeometry, pointMaterial);
    point3D.position.copy(position);
    scene.add(point3D);
    draggableObjects.push(point3D);

    // 2. Create 2D projection points and labels
    const viewMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff }); // White for dark mode
    const viewGeom = new THREE.CircleGeometry(0.05, 16);
    
    // Front View (p')
    const frontViewPoint = new THREE.Mesh(viewGeom, viewMaterial);
    const fvLabelDiv = document.createElement('div');
    fvLabelDiv.className = 'projection-label';
    fvLabelDiv.textContent = name.toLowerCase() + "'";
    const frontViewLabel = new CSS2DObject(fvLabelDiv);
    
    // Top View (p)
    const topViewPoint = new THREE.Mesh(viewGeom, viewMaterial);
    const tvLabelDiv = document.createElement('div');
    tvLabelDiv.className = 'projection-label';
    tvLabelDiv.textContent = name.toLowerCase();
    const topViewLabel = new CSS2DObject(tvLabelDiv);

    orthoScene.add(frontViewPoint, frontViewLabel, topViewPoint, topViewLabel);
    orthoDraggableObjects.push(frontViewPoint, topViewPoint);
    
    // 3. Create projector line
    const lineMaterial = new THREE.LineDashedMaterial({ color: 0x888888, dashSize: 0.1, gapSize: 0.05 }); // Lighter gray for dark mode
    const lineGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const projector = new THREE.Line(lineGeom, lineMaterial);
    orthoScene.add(projector);

    // 4. Link and store them
    const pointData: ProjectedPoint = {
        name,
        point3D,
        frontView: { point: frontViewPoint, label: frontViewLabel },
        topView: { point: topViewPoint, label: topViewLabel },
        projector
    };
    projectedPoints.push(pointData);
    updateProjections(pointData);

    setupDragControls();
}

function updateProjections(pointData: ProjectedPoint) {
    const pos3d = pointData.point3D.position;

    // Update Front View (x, y)
    pointData.frontView.point.position.set(pos3d.x, pos3d.y, 0);
    pointData.frontView.label.position.set(pos3d.x + 0.1, pos3d.y + 0.1, 0);

    // Update Top View (x, -z)
    pointData.topView.point.position.set(pos3d.x, -pos3d.z, 0);
    pointData.topView.label.position.set(pos3d.x + 0.1, -pos3d.z - 0.2, 0);

    // Update Projector
    const positions = pointData.projector.geometry.attributes.position as THREE.BufferAttribute;
    positions.setXYZ(0, pos3d.x, pos3d.y, 0);
    positions.setXYZ(1, pos3d.x, -pos3d.z, 0);
    positions.needsUpdate = true;
    pointData.projector.computeLineDistances();
}

function resetCameraView() {
    controls.reset();
    camera.position.set(5, 5, 5);
    camera.lookAt(0, 0, 0);
}

function resetAllPoints() {
     // Use a while loop to safely remove elements while iterating
     while (projectedPoints.length > 0) {
        const pointData = projectedPoints.pop();
        if (pointData) {
            // Remove from 3D scene
            scene.remove(pointData.point3D);
            pointData.point3D.geometry.dispose();
            (pointData.point3D.material as THREE.Material).dispose();

            // Remove from ortho scene and dispose
            orthoScene.remove(pointData.frontView.point);
            pointData.frontView.point.geometry.dispose();
            (pointData.frontView.point.material as THREE.Material).dispose();
            orthoScene.remove(pointData.frontView.label);
            
            orthoScene.remove(pointData.topView.point);
            pointData.topView.point.geometry.dispose();
            (pointData.topView.point.material as THREE.Material).dispose();
            orthoScene.remove(pointData.topView.label);

            orthoScene.remove(pointData.projector);
            pointData.projector.geometry.dispose();
            (pointData.projector.material as THREE.Material).dispose();
        }
    }

    // Clear draggable objects array
    draggableObjects.length = 0;
    orthoDraggableObjects.length = 0;
    
    // Reset naming index
    pointNameIndex = 0;

    // Re-setup drag controls with empty array to deactivate it
    setupDragControls();
    setupOrthoDragControls();
}

function onWindowResize() {
    const frustumSize = 10;
    // 3D View
    camera.aspect = view3D.clientWidth / view3D.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(view3D.clientWidth, view3D.clientHeight);
    labelRenderer.setSize(view3D.clientWidth, view3D.clientHeight);

    // Ortho View
    const aspect = viewOrtho.clientWidth / viewOrtho.clientHeight;
    orthoCamera.left = frustumSize * aspect / -2;
    orthoCamera.right = frustumSize * aspect / 2;
    orthoCamera.top = frustumSize / 2;
    orthoCamera.bottom = frustumSize / -2;
    orthoCamera.updateProjectionMatrix();
    orthoRenderer.setSize(viewOrtho.clientWidth, viewOrtho.clientHeight);
    orthoLabelRenderer.setSize(viewOrtho.clientWidth, viewOrtho.clientHeight);
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();

    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    
    orthoRenderer.render(orthoScene, orthoCamera);
    orthoLabelRenderer.render(orthoScene, orthoCamera);
}

init();
animate();