import { v2 as cloudinary } from 'cloudinary';
import './env.js';
/**
 * Dynamically resolves Cloudinary credentials from individual variables
 * or standard CLOUDINARY_URL connection strings.
 */
export declare function resolveCloudinaryCredentials(): {
    cloudName: string | undefined;
    apiKey: string | undefined;
    apiSecret: string | undefined;
};
/**
 * Configures Cloudinary instance dynamically with current environment variables.
 */
export declare function configureCloudinary(): boolean;
/**
 * Checks if Cloudinary is configured with valid credentials in the current environment.
 */
export declare function isCloudinaryConfigured(): boolean;
export default cloudinary;
//# sourceMappingURL=cloudinary.d.ts.map