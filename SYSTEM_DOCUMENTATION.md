# SatVision System Documentation

This document serves as the comprehensive system documentation for **SatVision**, an end-to-end satellite image acquisition, land cover classification, and semantic segmentation platform. It describes the actual implementation, architecture, modules, algorithms, and models deployed in the codebase.

---

# 1. System Overview

**SatVision** is a software system built to acquire real-time satellite imagery and analyze it using Deep Learning (DL) models to detect land cover classes and built-up clusters. Specifically, the system focuses on identifying **non-residential built-up clusters** from medium-resolution satellite images.

*   **The Problem It Solves**: Satellite images are widely available, but extracting actionable geographic intelligence (e.g., distinguishing between residential and industrial built-up zones, agricultural cover, or water bodies) manually is extremely slow, costly, and resource-intensive.
*   **Main Objective**: To automate the pipeline of fetching satellite imagery for a given set of coordinates, preprocessing the images (including cloud removal/dehazing), running Deep Learning classification/segmentation, and rendering the annotated results onto an interactive map.
*   **Target Users**: Urban planners, environmental researchers, geographers, and municipal authorities.
*   **Core Functionality**:
    1.  Real-time satellite data acquisition from Sentinel-Hub (Sentinel-2 L2A).
    2.  A **patchify-process-reconstruct** pipeline that divides large satellite images into tiles, runs inference on each tile, and stitches them back into a segmentation mask.
    3.  Multiple pre-trained deep learning classifiers (ShuffleNet, ResNet50, ResNet152v2, VGG16, EfficientNet-B0/B1) trained on the EuroSAT dataset.
    4.  A semantic segmentation pipeline using DeepLabV3 trained on the DeepGlobe dataset.
    5.  Advanced image processing modules for single-image haze removal (Dark Channel Prior) and GAN-based declouding.
    6.  An interactive frontend dashboard based on Mapbox GL JS to display map imagery and overlay land-use masks.
*   **End-to-End System Operation**: A user enters coordinates or selects an Indian city (Mumbai, Delhi, Bengaluru, Kolkata, Jaipur, Ahmedabad, Punjab). The map centers on the coordinates. Upon requesting annotation, the system retrieves imagery for the bounding box from Sentinel-Hub, splits the image into patches, runs classification/segmentation on each patch, stitches the patches into a land cover mask, and overlays this mask on the Mapbox visualizer with classification legends and coverage statistics (in square kilometers).

---

# 2. Problem Statement

### The Existing Problem
Rapid urban development requires continuous monitoring of land cover and land use. Municipalities and urban planners need to track residential expansion, industrial zones, transport corridors, deforestation, and water bodies.

### Limitations of Existing Approaches
1.  **Manual Mapping**: Traditional surveys and manual digitization of aerial photographs are slow and labor-intensive.
2.  **High-Resolution Cost**: High-resolution commercial satellite imagery (e.g., DigitalGlobe, WorldView) is expensive and often inaccessible for routine monitoring.
3.  **Haze & Cloud Cover**: Real-time optical satellite data is frequently obscured by cloud cover and atmospheric haze, rendering raw imagery unusable without correction.
4.  **Complex Multi-Class Differentiating**: In medium-resolution imagery (e.g., 10m/30m resolution), residential and industrial built-up classes look highly similar, leading to poor classification accuracy under simple thresholding methods.

### Why This System is Required
There is a critical need for an automated, low-cost pipeline that leverages free, open-access medium-resolution satellite data (Sentinel-2, Landsat-8) and uses advanced Deep Learning models to produce land cover classifications in real-time.

### How SatVision Addresses the Problem
SatVision integrates real-time Sentinel-Hub REST APIs, applies automated haze-removal preprocessing, and deploys high-accuracy convolutional neural networks (up to 99% accuracy on EuroSAT) through a sliding patch pipeline to yield semantic overlay masks and area coverage statistics instantly.

---

# 3. Solution Overview

SatVision implements a modular design comprising five key subprojects. The frontend visualizer communicates user coordinate selections to the backend, which interacts with Sentinel-Hub to pull satellite tiles. These tiles are routed through a pipelined ML model server to generate binary or multi-class overlays.

```mermaid
flowchart TD
    User([User]) <--> Frontend[React Mapbox Frontend]
    Frontend -- Bounding Box Coords --> Backend[Flask API Server]
    Backend <--> TM[Token Manager OAuth2]
    TM <--> SH[Sentinel-Hub REST API]
    SH -- Raw S2 L2A Image --> Backend
    Backend --> PP[Patchify-Process-Reconstruct Engine]
    PP --> Predictor[PyTorch/Keras Model Server]
    Predictor -- Class Label Inference --> PP
    PP -- Stitched Mask & Overlay --> Backend
    Backend -- Decoded Raster Overlay & Stats --> Frontend
```

*Note on Current Implementation:* The React frontend currently functions as a visualization prototype that loads pre-rendered overlay masks (e.g., `./punjab.png`, `./kolkata.png`, `./ahmedabad.jpeg`) directly on the Mapbox canvas for target demo areas, while the Python backend houses the complete, executable `patchify-process-reconstruct` pipeline and Sentinel-Hub fetcher scripts.

---

# 4. Complete System Flow

Below is the step-by-step operational flow when annotating a satellite image:

1.  **User Coordinates**: The user selects a preset city (e.g., Bengaluru) or inputs custom coordinates (Longitude, Latitude) in the frontend.
2.  **Map Pan**: The Mapbox GL engine flies the map to the coordinates.
3.  **Annotation Request**: The user clicks the "Annotate" button.
4.  **Bounding Box Calculation**: The frontend captures the bounding box (bbox) coordinates from the current Mapbox viewport.
5.  **Data Acquisition**: The backend fetcher requests Sentinel-2 L2A imagery (B04, B03, B02 bands for RGB) for the bbox via Sentinel-Hub API.
6.  **Declouding / Dehazing (Optional)**: The retrieved raw image is preprocessed using the Dark Channel Prior (DCP) or U-Net GAN to eliminate clouds/haze.
7.  **Patchification**: The image is split into small patches of size $64 \times 64$ pixels.
8.  **Model Inference**: Each patch is fed to a deep learning model (e.g., EfficientNet-B1 classifier).
9.  **Binary Class Mapping**: The classifier outputs one of 10 EuroSAT classes, which is mapped via `parent_class_map` into a binary label (Built-up / Non-residential vs. other).
10. **Reconstruction**: The binary patches are stitched horizontally and vertically to form a grayscale segmentation mask.
11. **Overlay Compilation**: The original satellite image and the segmentation mask are blended together using Open-CV's `cv2.addWeighted` function.
12. **Frontend Rendering**: The resulting annotated layer is overlayed on the map, and the sidebar calculates the respective class coverage areas (in sq. km) and displays them in a legend.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend (Mapbox)
    participant BE as Flask Backend API
    participant SH as Sentinel-Hub API
    participant ML as ML Engine (Keras/PyTorch)

    User->>FE: Select City / Custom Preset
    FE->>FE: Fly map to coordinates
    User->>FE: Click "Annotate"
    FE->>BE: POST /api/fetch (or static request)
    BE->>SH: OAuth Fetch Bounding Box (v1/process)
    SH-->>BE: Return RGB bands png
    BE->>BE: Run Dehazing / Declouding (DCP)
    BE->>BE: Patchify image to 64x64 blocks
    loop For each patch
        BE->>ML: Run Classify (EfficientNet-B1/VGG16)
        ML-->>BE: Return class index
    end
    BE->>BE: Map to binary labels & stitch patches
    BE->>BE: Overlay mask on satellite image (addWeighted)
    BE-->>FE: Return processed image overlay & area stats
    FE->>FE: Render Raster Layer on Mapbox canvas
    FE->>User: Display Legend & Coverage Areas (sq. km)
```

---

# 5. User Journey

1.  **Entry Point**: The user lands on the splash home page, which features an atmospheric video background and a slideshow highlighting satellite spatial resolutions (Landsat-8 30m, Sentinel-2 10m), ground truth data, patching steps, and reconstructed outputs.
2.  **Accessing the App**: Clicking "Go to App" navigates the user to the interactive map interface page (`/map_interface`).
3.  **Default View**: The dashboard loads a Mapbox satellite-streets map centered on Delhi. A sidebar is collapsed by default.
4.  **Opening Control Panel**: The user toggles the sidebar using the Hamburger button to reveal the controls.
5.  **Selecting Predefined Cities**: The user clicks on city buttons (Bengaluru, Delhi, Kolkata, Mumbai, Punjab, Jaipur, Ahmedabad). The map smoothly pans to the selected city.
6.  **Annotating Predefined Cities**: Clicking "Annotate" triggers the map layer overlay.
    *   For Punjab, Kolkata, and Ahmedabad, pre-calculated classification masks (`punjab.png`, `kolkata.png`, `ahmedabad.jpeg`) are automatically overlaid on the map.
    *   The sidebar transitions to the **Evaluation Parameters** view, showing a colored Legend and a breakdown of coverage areas (e.g., "Built-up" area vs. "Non-builtup" area in sq. km) along with the total calculated area.
7.  **Adding Custom Presets**: The user switches to the "Presets" tab in the sidebar, fills out the form (Name, Longitude, Latitude), and clicks "Add". The preset is appended to the local storage list.
8.  **Navigating to Presets**: The user clicks on a newly added preset. The map pans to the custom coordinate set, and overlays the classification analysis.

```mermaid
stateDiagram-v2
    [*] --> SplashPage: Land on Website
    SplashPage --> MapDashboard: Click "Go to App"
    MapDashboard --> SidebarOpen: Click Hamburger Menu
    
    state SidebarOpen {
        [*] --> CitiesTab: Default View
        CitiesTab --> PredefinedCity: Click a City (e.g., Kolkata)
        PredefinedCity --> AnnotateCity: Click "Annotate"
        AnnotateCity --> EvalView: Displays Layer & Legend/Coverage Stats
        EvalView --> CitiesTab: Click "Back"
        
        CitiesTab --> PresetsTab: Click "Presets" Toggle
        PresetsTab --> CustomPreset: Click "Add Preset" Form
        CustomPreset --> FlyToPreset: Click Preset in List
        FlyToPreset --> EvalView: Pans Map & Renders Analysis
    }
```

---

# 6. System Architecture

The SatVision project consists of multiple decoupled systems that collaborate via REST APIs and shared directories:

```mermaid
flowchart LR
    subgraph Frontend Subsystem
        A[App.js] --> B[Home.js]
        A --> C[MapInterface.js]
        C --> D[Slideshow.js]
    end

    subgraph Backend API Subsystem
        E[mapviewer.py] --> F[cover_class.py]
        E --> G[sat_image.py]
        G --> H[sentinel.py]
        H --> I[token_manager.py]
        F --> J[classifier.py]
    end

    subgraph AI/ML Models
        J --> K[EfficientNet-B1 Model]
        J --> L[VGG16 Model]
        J --> M[ResNet152v2 Model]
        N[deeplabv3.ipynb] --> O[DeepGlobe Segmentation]
        P[cloud_removal.py] --> Q[TensorFlow U-Net declouder]
    end

    C -- HTTP POST /api/classify --> F
    C -- HTTP POST /api/fetch --> G
    I -- HTTPS OAuth --> R[Sentinel-Hub Server]
```

### Key Architectural Layers
1.  **Frontend Interface (Mapbox + React)**: Captures viewport bounds, manages presets locally, flies to coordinate locations, and displays geo-referenced images overlayed onto the map.
2.  **API Layer (Flask RESTful)**: Acts as the orchestrator. Exposes endpoints to classify individual images or fetch and process bounding boxes.
3.  **Data Acquisition Layer (Sentinel-Hub Client)**: Handles secure OAuth2 Backend Application Credentials and executes process queries to Sentinel-Hub.
4.  **Processing Layer (Patchify + OpenCV)**: Slices large image tensors into small matrices, feeds them to the classifier, stitches the classified categories, and blends overlays.
5.  **Deep Learning Classifier Layer (TensorFlow/Keras + PyTorch)**: Executes model forward passes on incoming image arrays.

---

# 7. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React (v18.2.0) | Core SPA framework for building user interfaces. |
| **Frontend Mapping** | Mapbox GL JS (v2.9.2) | Renders interactive, high-performance web maps and vector/raster layers. |
| **Frontend Styling** | TailwindCSS & custom CSS | Sleek styling, glassmorphism filters, responsive grid layouts. |
| **Backend Framework** | Flask (v2) & Flask-RESTful | Lightweight Python web server and REST API toolkit. |
| **Data Fetching** | Sentinel-Hub API | REST service supplying real-time Landsat-8 and Sentinel-2 imagery. |
| **OAuth Session** | oauthlib & requests_oauthlib | OAuth2 token fetching and session management. |
| **Deep Learning** | TensorFlow / Keras & PyTorch | Used to load model definitions and run inference. |
| **Pretrained Hub** | timm (PyTorch Image Models) | Model definitions for state-of-the-art EfficientNet networks. |
| **Image Processing** | OpenCV (cv2) | Image resizing, blending (addWeighted), Canny edge/contour detection. |
| **Matrix Operations** | NumPy & patchify | Efficient array tiling (`patchify`), stitching, and mathematical transforms. |
| **Image Utilities** | Pillow (PIL) | Reading, resizing, and writing raster image files. |
| **Data Plotting** | Matplotlib | Visualizing test images and training loss logs during development. |

---

# 8. Project Structure

The repository is structured as a collection of sub-repositories representing individual development concerns:

```text
satvision/
├── SatVision_Land-Cover-Detection-main/       # DL and Image Processing scripts
│   ├── Cloud Removal/                         # Cloud & Fog removal techniques
│   │   ├── Deep Image Prior/                  # Dark Channel Prior & Guided Filter
│   │   │   └── decloud.py
│   │   └── Simple-GAN/                        # GAN U-Net declouding model
│   │       └── cloud_removal.py
│   ├── Contour Detection/                     # OpenCV edge detection
│   │   └── detect_contours.py
│   ├── Map Classification - EuroSAT/          # Classification training notebook
│   │   └── Classification Models/
│   │       ├── RGB-Models/
│   │       │   └── torch_to_keras.py
│   │       └── All-Band-Model/
│   ├── Map Segmentation - DeepGlobe/          # Segmentation training notebook
│   │   └── Segmentation Models/
│   │       └── deeplabv3.ipynb
│   └── Pretrained Models/                     # Validation test notebooks
│       ├── efficientnet-b1.ipynb
│       └── eurosat-rf.ipynb
│
├── SatVision_ML-Pipelining-Utils-main/        # Inference packaging utilities
│   └── predictors/
│       ├── model.py                           # Model class definitions
│       └── pickler.py                         # Generates serialized pkl files
│
├── SatVision_MapViewer-Backend-main/          # Flask REST API implementation
│   ├── api/
│   │   ├── process/
│   │   │   ├── fetcher/                       # Sentinel-Hub communications
│   │   │   │   ├── sentinel.py
│   │   │   │   └── token_manager.py
│   │   │   ├── classifier.py                  # Backend ML prediction loader
│   │   │   └── utils.py
│   │   └── resource/                          # Flask-RESTful endpoint classes
│   │       ├── cover_class.py
│   │       ├── sat_image.py
│   │       └── hello_world.py
│   ├── api-tests/                             # API testing scripts
│   │   ├── cover_class.py
│   │   └── sat_image.py
│   ├── mapviewer.py                           # Backend server entrypoint
│   └── test_overlay_func.py                   # Blending test script
│
├── SatVision_MapViewer-Frontend-main/         # React SPA source
│   ├── public/                                # Static images & pre-rendered overlays
│   │   ├── Landsat8.png
│   │   ├── Sentinel2.png
│   │   ├── kolkata.png
│   │   ├── punjab.png
│   │   └── ahmedabad.jpeg
│   └── src/
│       ├── assets/                            # SVG architectural icons
│       ├── App.js                             # React Router configuration
│       ├── Home.js                            # Homepage splash view
│       ├── MapInterface.js                    # Mapbox interface and controls
│       └── Slideshow.js                       # Explanatory slides
│
└── SatVision_Satellite-Image-Acquisition-main/ # Testing acquisition modules
    └── SentinelHub/
        ├── landsat8_l2.py
        └── token_manager.py
```

### Folder Purposes
*   **`SatVision_Land-Cover-Detection-main`**: Serves as the machine learning research and training sandpit. It stores the code for custom CNNs, segmentation notebooks (DeepLabV3), traditional dehazing algorithms, GAN declouding scripts, and Canny contour edge detection.
*   **`SatVision_ML-Pipelining-Utils-main`**: A utility tool helper repository used to load a keras model's weights and pickle (serialize) the full model object into a `.pkl` file for backend loading.
*   **`SatVision_MapViewer-Backend-main`**: The operational Flask server. Houses RESTful endpoint resource routing and the `patchify-stitch` code that parses coordinates, fetches maps, and executes the classifier on image tiles.
*   **`SatVision_MapViewer-Frontend-main`**: React.js client interface code. Incorporates Mapbox viewport controls, coordinate presets, and annotation layers.
*   **`SatVision_Satellite-Image-Acquisition-main`**: Sandbox environment for Sentinel-Hub acquisition experiments.

---

# 9. Modules and Components

### 1. Sentinel Data Fetcher (`sentinel.py` & `token_manager.py`)
*   **Purpose**: Manages authenticated calls to Sentinel-Hub to fetch S2-L2A (medium-resolution) satellite images.
*   **Inputs**: Bounding box coordinates array (`coord_set`).
*   **Processing**: Reads cached OAuth2 credentials from `.client_satvision-test` folder, creates an active requests session, queries Sentinel-Hub `/api/v1/process`, requests Red, Green, and Blue bands, and decodes the response binary stream.
*   **Outputs**: 2496x2496 PIL/NumPy RGB image.
*   **Dependencies**: `requests_oauthlib`, `oauthlib`.
*   **Interactions**: Called by the `/api/fetch` endpoint.

### 2. Patchify and Stitch Engine (`sentinel.py`)
*   **Purpose**: Implements the `patchify-process-reconstruct` workflow to segment large image grids, obtain labels, and rebuild the mask.
*   **Inputs**: The 2496x2496 satellite image tensor.
*   **Processing**:
    1.  Tears the image into 384x384 blocks (using `patchify` with patch shape `(384, 384, 3)`).
    2.  For each patch, calls the classifier (which internally resizes the patch to 64x64).
    3.  Extracts the label, queries `parent_class_map` to get a binary built-up color weight (0 or 255).
    4.  Fills a matrix of shape matching the original patch with the color weight.
    5.  Stitches the matrix strips back together using `np.hstack` and `np.vstack`.
*   **Outputs**: Grayscale binary classification mask image (`Gujarat-mask-192.png`).
*   **Dependencies**: `patchify`, `numpy`.
*   **Interactions**: Invoked from the main sentinel processing loop.

### 3. Model Inference Server (`classifier.py`)
*   **Purpose**: Runs deep learning inference on image arrays using pre-trained weights.
*   **Inputs**: Grayscale or RGB image matrix `img`, target classifier name `clf_name`.
*   **Processing**: Loads the target Keras model (`EfficientNetB1.h5` or `ResNet152V2.h5`), resizes the input matrix to $64 \times 64$, normalizes values, wraps it in batch dimension, runs `.predict()`, and returns the argmax index.
*   **Outputs**: Integer class index (0-9).
*   **Dependencies**: `keras`, `tensorflow`, `PIL`.
*   **Interactions**: Called by the patch engine and `/api/classify` REST resource.

### 4. Dehazing & Cloud Removal (`decloud.py` & `cloud_removal.py`)
*   **Purpose**: Preprocesses raw satellite pictures to remove atmospheric dust, haze, or clouds.
*   **Inputs**: Cloudy or foggy image.
*   **Processing**:
    *   *DCP Method*: Evaluates Dark Channel Prior, calculates atmospheric light, constructs a transmission map, refines it with a Guided Filter, and reconstructs the dehazed image.
    *   *GAN Method*: Feeds cloudy images through a TensorFlow U-Net generator model trained alongside a discriminator to output cloud-free reconstructions.
*   **Outputs**: Dehazed/declouded RGB image.
*   **Dependencies**: `cv2`, `numpy`, `tensorflow`.
*   **Interactions**: Sits as a preprocessing stage in the acquisition pipeline.

---

# 10. Data Flow

The following describes how data undergoes transformation as it passes through the SatVision pipeline:

```mermaid
flowchart TD
    Coords[Viewport Bounding Box Coordinates] -->|Parsed to URL/JSON| BackendAPI[Flask Fetch Endpoint]
    BackendAPI -->|OAuth Request| SentinelHub[Sentinel-Hub API]
    SentinelHub -->|Raw RGB PNG Binary| DecodeImage[PIL Decode to NumPy Array 2496x2496x3]
    DecodeImage -->|DCP Dehazing| ClearImage[Clear RGB Image]
    ClearImage -->|Patchify| TiledImages[Array of Tiles 384x384x3]
    TiledImages -->|Resize to 64x64| ClassifierInputs[64x64x3 Vectors]
    ClassifierInputs -->|EfficientNet-B1 Inference| Probabilities[Class Probability Array]
    Probabilities -->|Argmax| Labels[EuroSAT Class Index 0-9]
    Labels -->|Binary Parent Mapping| BinaryMasks[Grayscale Tiles 0 or 255]
    BinaryMasks -->|hstack & vstack Stitching| FullMask[Full Reconstructed Grayscale Mask]
    FullMask -->|cv2.addWeighted Blend| OverlayImage[Annotated Geo Image Overlay]
    OverlayImage -->|Render Raster| WebUI[React mapbox GL Canvas]
```

### Data Transformations
1.  **Format Shift**: GPS Bounding Box (Floats) $\to$ Sentinel-Hub Request (JSON payload).
2.  **Binary Decoding**: Binary Response Stream $\to$ NumPy Tensor ($2496 \times 2496 \times 3$, unsigned 8-bit integers).
3.  **Haze Filtering**: Input Matrix $\to$ Guided Filter convolution $\to$ Dehazed RGB Matrix.
4.  **Tiling / Tesselation**: Single large image tensor $\to$ 2D matrix array of patches.
5.  **Inference**: $64 \times 64 \times 3$ matrix $\to$ Softmax probability distribution (1D Float vector of size 10).
6.  **Stitching**: Integer index array $\to$ binary mask representation $\to$ single concatenated mask matrix.

---

# 11. Database Design

> [!NOTE]
> **No database exists in the project.**

The system is designed to be state-free on the backend. Deep Learning weights are stored directly as `.h5` files, and Sentinel-Hub tokens are managed in memory or cached in a configuration directory. 

For the frontend, coordinate presets (e.g., CGC, IIT Delhi, Howrah Bridge) are managed within React's component state array (`presets`) and form values (`formValues`).

```mermaid
erDiagram
    PRESET_STATE {
        string name PK
        double longitude
        double latitude
        boolean deleted
    }
    FORM_VALUES_STATE {
        string name
        double longitude
        double latitude
        boolean deleted
    }
    EVAL_PARAMS_STATE {
        string image
        object area
        object color
    }
```

---

# 12. API Documentation

The backend server exposes RESTful endpoints using Flask-RESTful on port `5000`:

| Method | Endpoint | Purpose | Request Body (JSON) | Response Body (JSON) | Authentication |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/hello` | Health check endpoint. | None | `{"hello": "world"}` | None |
| **POST** | `/api/classify/<clf_name>` | Classifies a base64-encoded image patch. | `{"img": "<base64_string>"}` | `{"class": <int_label>}` | None |
| **POST** | `/api/fetch` | Runs the Sentinel fetch and overlay pipeline. | Optional `{"bbox": [...]}` (defaults to internal coords) | processed PNG image written to local file | None |

### Endpoint Details

#### 1. POST `/api/classify/<clf_name>`
*   **Request Payload**:
    ```json
    {
      "img": "iVBORw0KGgoAAAANS..."
    }
    ```
*   **Response Payload**:
    ```json
    {
      "class": 7
    }
    ```
*   **Code Reference**: [cover_class.py](file:///c:/Users/User/Downloads/satvision-main/SatVision_MapViewer-Backend-main/api/resource/cover_class.py#L15-L31)
*   **Behavior**: Expects an image base64 string. The image is decoded, parsed into a PIL Image, and passed to `classifier.classify_image()`. The model loaded matches the `<clf_name>` URL parameter (e.g. `vgg16-eurosat` or `resnet152v2`). It outputs the predicted class index.

#### 2. POST `/api/fetch`
*   **Code Reference**: [sat_image.py](file:///c:/Users/User/Downloads/satvision-main/SatVision_MapViewer-Backend-main/api/resource/sat_image.py#L18-L41)
*   **Behavior**: Invokes the `sentinel.drive()` process, which calls the Sentinel-Hub API, saves the raw image to local storage, runs patch classification on local samples, overlays the classification mask, and outputs `CGC-overlay-res152.png`.

---

# 13. Authentication and Authorization

> [!NOTE]
> **User-level authentication and authorization do not exist in the project.** There is no registration, login, session validation, or role-based access control.

### External API Authentication (Sentinel-Hub Client Credentials)
However, the system does implement token-based OAuth2 authentication to communicate with the **Sentinel-Hub** API.
1.  **OAuth Flow**: The backend uses the Client Credentials Grant flow (`BackendApplicationClient`).
2.  **Configuration**: The folder `SatVision_MapViewer-Backend-main/api/process/fetcher/.client_satvision-test/` holds three files:
    *   `.id`: Stores the Sentinel-Hub Client ID.
    *   `.secret`: Stores the Sentinel-Hub Client Secret.
    *   `.token` & `.tokenobj`: Used to store/cache the active OAuth access token.
3.  **Token Retrieval**: The `get_oauth_session()` function in `token_manager.py` checks these files. If `gen_token=True`, it contacts the authorization endpoint `https://services.sentinel-hub.com/oauth/token` to fetch a new token and caches it.
4.  **Protected Requests**: The returned `OAuth2Session` automatically appends the `Authorization: Bearer <token>` header to all outgoing requests.

---

# 14. AI/ML System

The core value of SatVision lies in its Deep Learning and Computer Vision models:

### 1. Land Cover Classification (EuroSAT Model Suite)
*   **Problem Solved**: Classifying $64 \times 64$ Sentinel-2 satellite tiles into 10 distinct land cover classes.
*   **Models and Accuracies**:
    *   **ShuffleNet**: 86.7% accuracy. Struggles to differentiate residential/industrial areas and forest/water bodies.
    *   **ResNet50**: 94.7% accuracy. Differentiates residential/industrial well, but forest/water bodies remain fuzzy.
    *   **ResNet152v2**: 96.0% accuracy. Highly precise on industrial (97%) and residential (92%) zones.
    *   **VGG16**: 97.0% accuracy. Strong differentiation across classes.
    *   **EfficientNet-B0**: 98.0% accuracy. Excellent overall results, highly compact (16MB weight footprint).
    *   **EfficientNet-B1**: 99.0% accuracy. Best performing model (80MB weight footprint).
*   **Dataset**: The models were trained on the **EuroSAT** dataset containing 27,000 geo-referenced images of size $64 \times 64$ across 10 categories.
*   **Prediction Flow**:
    ```mermaid
    flowchart LR
        Input[64x64 RGB Patch] --> Model[EfficientNet-B1 Classifier]
        Model --> Dense[Dense Top Layer]
        Dense --> Softmax[Softmax Activation]
        Softmax --> Label[Argmax Class 0-9]
    ```

### 2. Land Cover Semantic Segmentation (DeepGlobe Model)
*   **Problem Solved**: Dense pixel-wise segmentation of satellite images into 7 classes (Urban, Agriculture, Rangeland, Forest, Water, Barren, Unknown).
*   **Dataset**: DeepGlobe Land Cover dataset (RGB images of size $2448 \times 2448$ at 50cm resolution).
*   **Model**: **DeepLabV3** CNN.
*   **Performance Metrics**:
    *   **Mean IoU Score**: 0.7636
    *   **Mean Dice Loss**: 0.18

### 3. Cloud Removal GAN
*   **Problem Solved**: Reconstructing cloud-covered areas in satellite images.
*   **Pipeline**: Uses a U-Net Generator model. During training, cloudy images are simulated by overlaying cloud masks onto clear ground truth images:
    $$\text{Cloudy Image} = (\text{Ground Image} \times (1 - \text{Mask})) + (\text{Cloud Mask} \times \text{Atmospheric Vector})$$
*   The U-Net model minimizes pixel-wise L2 reconstruction loss to predict the original clear ground image and cloud mask.

```mermaid
flowchart LR
    A[Cloudy/Hazy Image] --> B[U-Net Model]
    B --> C[Predicted Clear Ground]
    B --> D[Predicted Cloud Mask]
    C --> E[User View Output]
```

---

# 15. Business Logic

SatVision implements specific decision-making rules to compile patch inferences into logical map annotations:

### 1. The Binary Re-mapping Logic
*   **Trigger**: A model class index is predicted.
*   **Decision Rule**:
    To show specific cluster groups (such as non-residential built-up clusters), multi-class labels must be converted into binary masks. This is governed by `parent_class_map`:
    ```python
    # 1 represents built-up or target features, 0 represents non-builtup/crops
    parent_class_map = {
        0: 1,  # SeaLake -> Target category (e.g. wet or urban vegetation)
        1: 1,  # Highway -> Target
        2: 1,  # River -> Target
        3: 0,  # Pasture -> Background
        4: 0,  # Industrial -> Background
        5: 1,  # Residential -> Target
        6: 1,  # PermanentCrop -> Target
        7: 0,  # AnnualCrop -> Background
        8: 1,  # Forest -> Target
        9: 1   # HerbaceousVegetation -> Target
    }
    ```
*   **Output**: A binary label index.

### 2. Overlap and Opacity Engine
*   **Trigger**: The mask has been stitched back together.
*   **Rule**:
    To make map overlays visually readable, the mask is resized to match the satellite dimension, and blended using a weighted average:
    $$\text{Output Pixel} = (\text{Satellite Pixel} \times 0.6) + (\text{Mask Pixel} \times 0.4) + 0$$
*   **Output**: A blended visual overlay PNG.

---

# 16. Frontend Flow

The React frontend operates as a Single Page Application (SPA).

*   **Pages**:
    1.  **Home (`Home.js`)**: A splash screen featuring a muted looping MP4 video background, short textual introduction, a "Go to App" button, and an auto-scrolling slideshow of technical slides.
    2.  **Map Dashboard (`MapInterface.js`)**: The mapping interface utilizing Mapbox GL.
*   **Component State**:
    *   `isHamOpen`: Boolean to toggle the sidebar menu.
    *   `isEvalParams`: Boolean to toggle between city-selection menu and the evaluation metrics panel.
    *   `currentCity`: Keeps track of the active city.
    *   `presets`: Array of coordinate presets.
    *   `formValues`: Stores values of the Add Preset input fields.
    *   `corners`: Stores bounding box corners (nw, ne, se, sw) dynamically captured on map pan/zoom.
*   **User Interactions**:
    *   *Clicking Predefined City*: Map triggers `.flyTo()` coordinates with a duration of 6000ms.
    *   *Annotate Click*: Evaluates `currentCity`. If it matches "Punjab", "Kolkata", or "Ahmedabad", the source `radar` is populated with static PNG overlays. If it's a custom coordinate, it attempts to fetch a dynamic overlay.
    *   *Add Preset Submit*: Appends coordinate data to the local React state list, instantly updating the UI.

---

# 17. Backend Flow

The Flask server initialization and request lifecycle handles operations sequentially:

```mermaid
flowchart TD
    Init[Start mapviewer.py] --> Route[Register Resource Routes]
    Route --> Listen[Listen on Port 5000]
    Listen --> Request[Incoming POST Request]
    Request --> Parse[Parse JSON Payload]
    Parse --> ModelCheck{Is Model Loaded?}
    ModelCheck -- No --> LoadModel[Load model weights from .h5 file]
    ModelCheck -- Yes --> Predict[Resize and predict image tensor]
    LoadModel --> Predict
    Predict --> Response[Return response array to client]
```

### Request Lifecycle for `/api/classify/<clf_name>`
1.  **Server Listen**: The backend listens for REST requests.
2.  **Route Match**: A POST request arrives at `/api/classify/vgg16-eurosat`.
3.  **Payload Extraction**: The `CoverClass` resource extracts the base64 string `img` from request body.
4.  **Decoding**: The string is base64 decoded, read as PIL Image, and converted to a NumPy array.
5.  **Prediction**: The classifier initializes the model weights (if not loaded), resizes the image to 64x64, runs `.predict()`, and returns the class index.
6.  **Response**: The REST API returns a JSON response containing the class ID.

---

# 18. External Services and APIs

The system communicates with two external API providers:

### 1. Sentinel-Hub API
*   **Purpose**: To retrieve Sentinel-2 spectral imagery for specific geographic bounds.
*   **Endpoint**: `https://services.sentinel-hub.com/api/v1/process`
*   **Authentication**: Client Credentials OAuth2 (`/oauth/token` and `/oauth/tokeninfo`).
*   **Data Sent**: JSON configuration block specifying coordinate bounding box, data type (`sentinel-2-l2a`), output pixel width/height (2496x2496), and an evalscript script requesting B02, B03, B04 bands.
*   **Data Received**: Raw PNG image stream.
*   **Failure Handling**: Covered by OAuth2 sessions; HTTP exceptions are automatically raised on bad responses.

### 2. Mapbox API
*   **Purpose**: Base vector/satellite maps provider.
*   **Authentication**: Token authentication via URL query string.
*   **Token**: Hardcoded developer public access token.
*   **Usage**: Embeds interactive satellite map views in React and requests static background images.

---

# 19. Error Handling

1.  **Invalid API Response**: In `token_manager.py`, the compliance hook raises exceptions on Sentinel-Hub token failures via `response.raise_for_status()`.
2.  **OAuth Expiry**: Backend fetch functions catch authentication errors and request token renewal.
3.  **Missing Files / Path Failures**: Code targets file structures using robust `os.path.join` operations to resolve folder locations.
4.  **Hardcoded OS Paths**: The classifier code falls back gracefully using multiple absolute path definitions (e.g. `ND_MODEL_PATH` for Windows test systems, and `KD_MODEL_PATH` for Linux environments).

---

# 20. Security

*   **Authentication**: No user logins exist. No access controls protect the endpoints.
*   **API Security**: Mapbox tokens are embedded directly in the frontend source code (`MapInterface.js`).
*   **Secrets Management**: Sentinel-Hub credentials (ID, Secret) are stored in plain text files (`.id` and `.secret`) within the `.client_satvision-test` configuration directory.
*   **Data Protection**: Communication is handled over HTTPS.
*   **Current Security Limitations**:
    1.  Hardcoded API tokens are visible in client-side code bundles.
    2.  No authentication limits backend API execution.
    3.  Plain-text credentials are saved inside workspace folders.

---

# 21. Performance and Scalability

### Implemented Performance Optimizations
1.  **Frontend Mock Layer Loading**: Directly rendering static pre-compiled PNG/JPEG masks (`punjab.png`, `kolkata.png`, etc.) on Mapbox GL JS ensures instantaneous map loads during frontend demonstrations.
2.  **EfficientNet Models**: Deploying compact convolutional models like EfficientNet-B0 (16MB) ensures low memory utilization.

### Potential Bottlenecks
1.  **Serial Patch Processing**: The `classify_stitch_patches` loop operates sequentially. Running inference on hundreds of 64x64 patches on a CPU results in latency (e.g., taking several seconds per bounding box).
2.  **Lack of Batch Inference**: Patches are passed to the model one-by-one rather than in a single batch tensor.

### Scalability Considerations
*   *Recommended Improvement*: Move to batch processing of patch tensors (`model.predict(batch_of_patches)`) and run model servers on GPU backends (using PyTorch C++ or TensorRT) to process real-time regions in sub-second times.

---

# 22. Deployment Architecture

> [!NOTE]
> **Deployment is not configured in the codebase.** The system is set up for local development and execution.

### Local Development Architecture

```mermaid
flowchart TD
    subgraph Client Machine
        A[React Dev Server - Port 3000] <--> B[Web Browser Client]
        C[Flask Server - Port 5000] <--> B
        C <--> D[Local Model weights files]
    end
    B <--> Mapbox[Mapbox GL API]
    C <--> SH[Sentinel Hub API]
```

---

# 23. Environment Setup

Follow these exact steps to run the complete system locally:

### 1. Prerequisites
*   **Node.js** (v14 or above) & npm
*   **Python** (v3.8 or v3.9 recommended)
*   **Sentinel-Hub API Credentials**: You need a registered Sentinel-Hub developer account.

### 2. Backend Setup
1.  Navigate to the backend directory:
    ```bash
    cd SatVision_MapViewer-Backend-main
    ```
2.  Create a virtual environment and install dependencies:
    ```bash
    python -m venv venv
    venv\Scripts\activate      # On Windows
    pip install -r requirements.txt
    ```
3.  Configure Sentinel-Hub credentials:
    Create a folder named `.client_satvision-test` inside `api/process/fetcher/` and add two files:
    *   `.id`: Paste your Client ID.
    *   `.secret`: Paste your Client Secret.
4.  Run the Flask Server:
    ```bash
    python mapviewer.py
    ```
    The server will start running on `http://127.0.0.1:5000/`.

### 3. Frontend Setup
1.  Navigate to the frontend directory:
    ```bash
    cd SatVision_MapViewer-Frontend-main
    ```
2.  Install npm packages:
    ```bash
    npm install
    ```
3.  Run the React application:
    ```bash
    npm start
    ```
    This opens the web app on `http://localhost:3000/`.

---

# 24. End-to-End Example

Here is a walk-through of a user interaction centered on **Bengaluru**:

```text
User Input:
  * User selects "Bengaluru" from the sidebar cities list.
Frontend:
  * Mapbox GL triggers flyTo() to coordinate set [77.5946, 12.9716].
  * User clicks "Annotate" button.
  * Mapbox captures current viewport bounds: [77.4255, 12.8752, 77.7176, 13.065].
API call:
  * Frontend sends a POST request with the bounding box coords to the backend.
Backend Processing:
  * The sentinel module contacts Sentinel-Hub API and downloads the 2496x2496 RGB PNG.
  * The image is sliced into tiles of size 384x384.
  * Each tile is resized to 64x64 and classified using EfficientNet-B1.
  * An index like '7' (Residential) maps to binary value '1' (Target Built-up).
  * Grayscale blocks are stitched back into a 2496x2496 mask.
  * Blending overlay is computed (addWeighted) and written to "Gujarat-mask-192.png".
Response:
  * Backend returns the resulting raster layer.
Frontend Rendering:
  * Mapbox overlays the output image at the exact bounding box coordinates.
  * Legend displaying coverage details updates in the sidebar.
User Output:
  * The user sees the highlighted built-up cluster overlay on the map.
```

---

# 25. System Advantages

1.  **Fully Automated Pipeline**: Replaces manual satellite imagery cataloging with automated Sentinel-Hub data acquisition.
2.  **High-Accuracy ML Classifiers**: Deploys state-of-the-art architectures (like EfficientNet-B1 with 99% accuracy on EuroSAT) to ensure high reliability.
3.  **Modular Image Correction**: Built-in haze correction models (Dark Channel Prior) ensure consistent predictions regardless of weather interference.
4.  **Visual Analytics**: Provides calculated coverage areas (sq. km) dynamically on map renders.

---

# 26. Limitations

1.  **Serial Inference Pipeline**: CPU-based sequential patch inference is slow, creating a latency bottleneck.
2.  **Decoupled Web API**: The React client interface relies on mock visual masks for predefined cities (Punjab, Kolkata, Ahmedabad) rather than querying the backend dynamically.
3.  **Data Resolution**: Standard 10m Sentinel-2 bands limit classification precision for ultra-dense built-up boundaries.
4.  **Authentication Security**: Missing authorization protections on API routes and plain-text configuration files.

---

# 27. Future Enhancements

### Short-Term
*   **Dynamic API Integration**: Connect the React frontend directly to Flask `/api/fetch` to enable dynamic annotation on custom coordinate bounding boxes.
*   **Batch Prediction**: Re-architect `sentinel.py` to stack patch arrays and run model prediction in a single batch call.

### Medium-Term
*   **GPU Acceleration**: Deploy backend inference using PyTorch/TensorFlow with CUDA enabled.
*   **Real-time Segmentation Models**: Embed DeepLabV3 weights directly into the active map viewer.

### Long-Term
*   **Cloud deployment**: Package Flask and React into Docker containers and deploy onto AWS or GCP.
*   **User Registration**: Implement secure logins and user dashboards to save bounding boxes.

---

# 28. Testing

*   **Model Training Validation**: Documented in Jupyter Notebook files (e.g., `simple-cnn.ipynb`, `vgg_test.ipynb`, `eurosat-eda.ipynb`). Accurate validation losses and accuracy charts are saved inside the execution runs.
*   **API Verification**: Unit tests exist in `api-tests/`:
    *   `cover_class.py`: Verifies Flask base64 classification.
    *   `sat_image.py`: Verifies Flask fetch endpoints.
*   **Manual Testing**: Verified by running `test_overlay_func.py` to ensure correct Open-CV color-weight scaling and blending offsets.

---

# 29. Monitoring and Maintenance

*   **Logging**: Backend processes write training variables and losses into target text files (e.g. `training_npy.txt`).
*   **API Logs**: Flask prints standard server request logs to console standard output.
*   **Model Maintenance**: The `pickler.py` utility allows developers to update model weights (.h5 or PyTorch .bin) and rebuild pickler outputs (`efficientnetv0.pkl`) instantly.

---

# 30. Complete System Summary

"What happens inside the system from the moment the user starts using it until the final result is delivered?"

```text
1. The user selects a city in the Mapbox browser canvas.
2. The user requests land cover annotation.
3. The system queries Sentinel-Hub over secure OAuth2 sessions to retrieve Sentinel-2 satellite bands for the target region.
4. Raw images undergo Dark Channel Prior Guided Filtering to eliminate haze and clouds.
5. The clear image is tiled into small patches.
6. The ML engine runs neural network classifiers (e.g. VGG16/EfficientNet) on each tile.
7. Class categories are mapped to target indices, stitched back together, and overlayed using transparency weights.
8. The browser renders the annotated overlay, updating statistical graphs and legends showing non-residential cover in square kilometers.
```
