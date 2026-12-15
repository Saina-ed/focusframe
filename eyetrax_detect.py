def model_predict():
    from eyetrax import GazeEstimator
    import cv2
    estimator = GazeEstimator()
    estimator.load_model("gaze_model.pkl")

    cap = cv2.VideoCapture(0)

    while True:
        # Extract features from frame
        ret, frame = cap.read()
        features, blink = estimator.extract_features(frame)

        # Predict screen coordinates
        if features is not None and not blink:
            x, y = estimator.predict([features])[0]
            print(f"Gaze: ({x:.0f}, {y:.0f})")
model_predict()