// カメラ映像に重ねる透過3Dレイヤー
let scene, camera, renderer;
const VIEW_HEIGHT = 7.5;

function initScene() {
  const container = document.getElementById('canvas-container');
  scene = new THREE.Scene();
  scene.background = null;

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.OrthographicCamera(
    -VIEW_HEIGHT * aspect / 2,
    VIEW_HEIGHT * aspect / 2,
    VIEW_HEIGHT / 2,
    -VIEW_HEIGHT / 2,
    0.1,
    100
  );
  camera.position.set(0, 0, 12);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.05));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(-3, 5, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x93dfff, 0.65);
  rimLight.position.set(4, -2, 4);
  scene.add(rimLight);

  window.addEventListener('resize', onWindowResize);
}

function getWorldViewportSize() {
  return {
    width: VIEW_HEIGHT * (window.innerWidth / window.innerHeight),
    height: VIEW_HEIGHT
  };
}

// screenX/screenY are normalized CSS viewport coordinates in [0, 1].
function getScreenToWorldPoint(screenX, screenY, z = 0) {
  const viewport = getWorldViewportSize();
  return new THREE.Vector3(
    (screenX - 0.5) * viewport.width,
    (0.5 - screenY) * viewport.height,
    z
  );
}

function onWindowResize() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.left = -VIEW_HEIGHT * aspect / 2;
  camera.right = VIEW_HEIGHT * aspect / 2;
  camera.top = VIEW_HEIGHT / 2;
  camera.bottom = -VIEW_HEIGHT / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}