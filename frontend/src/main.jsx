import React from "react";
import {createRoot} from "react-dom/client";
import {Amplify} from "aws-amplify";
import App from "./App.jsx";
import "./styles.css";
const region=import.meta.env.VITE_AWS_REGION, userPoolId=import.meta.env.VITE_COGNITO_USER_POOL_ID, userPoolClientId=import.meta.env.VITE_COGNITO_CLIENT_ID;
if(region&&userPoolId&&userPoolClientId) Amplify.configure({Auth:{Cognito:{userPoolId,userPoolClientId,loginWith:{email:true}}}});
createRoot(document.getElementById("root")).render(<React.StrictMode><App configured={Boolean(region&&userPoolId&&userPoolClientId)}/></React.StrictMode>);