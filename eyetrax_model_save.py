
import cv2

# Create estimator and calibrate
def save_model():
    from eyetrax import GazeEstimator, run_9_point_calibration
    estimator = GazeEstimator()
    run_9_point_calibration(estimator)

    # Save model
    estimator.save_model("gaze_model.pkl")
save_model()

